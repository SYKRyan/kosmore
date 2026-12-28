import { validateCatalog, validatePrices, yesterday } from "./shared/focus-data";
import { readSettings as readFocusSettings } from "./shared/settings";
import { increment } from "./diagnostics";
import { marketSamples } from "./pricing-collection";
import { retryDelay } from "./shared/retry-delay";
import { ReportSync } from "./market-report-sync";
import { ListingHistorySync } from "./listing-history-sync";
import { ServicesCardStore, type CachedCard, type CachedListings } from "./services-card-store";
import {
  parseServicesCard,
  parseServicesListings,
  servicesBase,
  servicesPermission,
  SERVICES_STATE_KEY,
  validCardId,
  type CardView,
  type ConnectionStatus,
} from "./shared/services";
import { object } from "./kosmora/contracts";
import { FINISHES, messageOf } from "./shared/types";
import { resolveMarket } from "./shared/market-resolver";

import {
  BatchUsage,
  BATCH_SIZE,
  NearbyCandidates,
  selectBatch,
  wanted,
  type Job,
  type QueueOptions,
} from "./shared/service-batching";
const DAY = 86_400_000;
const DEFERRED_CARD_KEY = "kosmore.deferredCard";
const PENDING_LINK_KEY = "kosmore.pendingAccountLink";
const CALLBACK_RULE_ID = 1;

interface PendingLink {
  target: string;
  state: string;
  verifier: string;
  authorizationUrl: string;
  expiresAt: number;
  inviteHash?: string;
}

interface Session {
  token: string;
  handle?: string;
  playerId: string;
  expiresAt: number;
  blocked?: boolean;
  scopes?: string[];
}

export function installServicesBackground() {
  const store = new ServicesCardStore();
  let base = "";
  let defaultBase: string;
  let usesDefault = true;
  let session: Session | undefined;
  let generation = new AbortController();
  let lastPrune = 0;
  const jobs = new Map<string, Job>();
  const aheadByDocument = new Map<string, AbortController>();
  let flushing = false;
  let linking: AbortController | undefined;
  let pendingLink: PendingLink | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryAt = 0;
  let failedUntil = 0;
  const retryCards = new Map<string, number>();
  let listingLoad: Promise<void> | undefined;
  let listingRetryAt = 0;
  const nearby = new NearbyCandidates();
  let usage = new BatchUsage();
  const passive = new Set<string>();
  let deferred: string | undefined;
  const config = fetch(chrome.runtime.getURL("services-config.json")).then(async (response) => {
    if (!response.ok) throw new Error("Could not load the packaged Services URL.");
    const data = object(await response.json());
    if (typeof data.defaultBaseUrl !== "string")
      throw new Error("Missing defaultBaseUrl in services-config.json.");
    return {
      defaultBase: servicesBase(data.defaultBaseUrl),
      legacyBase:
        typeof data.legacyBaseUrl === "string" ? servicesBase(data.legacyBaseUrl) : undefined,
    };
  });
  const ready = Promise.all([store.connection(), config]).then(async ([connection, packaged]) => {
    defaultBase = packaged.defaultBase;
    const savedBase = connection?.base || defaultBase;
    usesDefault =
      connection?.usesDefault ?? (savedBase === defaultBase || savedBase === packaged.legacyBase);
    base = usesDefault ? defaultBase : savedBase;
    const baseChanged = !!connection && connection.base !== base;
    session = baseChanged ? undefined : connection?.session;
    if (connection && (baseChanged || connection.usesDefault === undefined))
      await store.saveConnection({ base, usesDefault, session }, baseChanged);
    pendingLink = (await chrome.storage.session?.get(PENDING_LINK_KEY))?.[PENDING_LINK_KEY] as
      PendingLink | undefined;
    if (pendingLink && pendingLink.target !== base) await clearPendingLink();
    if (baseChanged) await persistDeferred();
    const saved = (await chrome.storage?.session?.get(DEFERRED_CARD_KEY))?.[DEFERRED_CARD_KEY] as
      { base?: string; player?: string; id?: unknown } | undefined;
    if (saved?.base === base && saved?.player === session?.playerId && validCardId(saved?.id))
      deferred = saved.id;
  });
  let connectionWrites: Promise<unknown> = Promise.resolve();
  const serialize = <T>(operation: () => Promise<T>) => {
    const result = connectionWrites.then(operation);
    connectionWrites = result.catch(() => {});
    return result;
  };
  const policy = fetch(chrome.runtime.getURL("card-cache-config.json")).then(async (response) => {
    const data = object(await response.json());
    const days = data.retentionDays,
      seconds = data.freshnessSeconds;
    if (
      typeof days !== "number" ||
      !Number.isInteger(days) ||
      days < 1 ||
      typeof seconds !== "number" ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > days * 86_400
    )
      throw new Error("Invalid card cache configuration.");
    return { retention: days * DAY, freshness: seconds * 1000 };
  });
  void policy.catch(() => {});
  void ready.catch(() => {});

  const history = new ListingHistorySync(async () => {
    await ready;
    const linked = session,
      url = base,
      signal = generation.signal;
    if (
      !linked?.handle ||
      linked.blocked ||
      linked.expiresAt <= Date.now() ||
      (linked.scopes && !linked.scopes.includes("listings"))
    )
      return;
    return {
      scope: JSON.stringify([url, linked.playerId]),
      handle: linked.handle.toLowerCase(),
      signal,
      async request(path, method = "GET", body) {
        const response = await call(url, path, signal, linked.token, body, method);
        if (
          response.status === 403 &&
          (
            await response
              .clone()
              .json()
              .catch(() => ({}))
          )?.error === "scope_missing"
        )
          await serialize(async () => {
            if (!signal.aborted && session === linked)
              await replace(url, {
                ...linked,
                scopes: (linked.scopes ?? ["identity"]).filter((s) => s !== "listings"),
              });
          });
        else await accessDenied(response, url, linked, signal);
        return response;
      },
    };
  });
  history.install();
  const reports = new ReportSync(async () => {
    await ready;
    const linked = session,
      url = base,
      signal = generation.signal;
    if (!linked || linked.blocked || linked.expiresAt <= Date.now()) return;
    return {
      scope: JSON.stringify([url, linked.playerId]),
      signal,
      async read(route, known, controller) {
        const response = await call(
          url,
          route,
          controller,
          linked.token,
          undefined,
          "GET",
          undefined,
          known,
        );
        await accessDenied(response, url, linked, signal);
        return response;
      },
    };
  });
  reports.install();

  const status = (): ConnectionStatus => ({
    base,
    ...(session && {
      playerId: session.playerId,
      handle: session.handle ?? "Linked Kosmora account",
      expiresAt: session.expiresAt,
      blocked: session.blocked,
    }),
  });

  async function persistDeferred(id?: string) {
    deferred = id;
    if (id)
      await chrome.storage?.session
        ?.set({ [DEFERRED_CARD_KEY]: { id, base, player: session?.playerId } })
        .catch(() => {});
    else await chrome.storage?.session?.remove(DEFERRED_CARD_KEY).catch(() => {});
  }

  async function replace(nextBase: string, nextSession?: Session, nextUsesDefault = usesDefault) {
    await clearPendingLink();
    reports.stop();
    fusionReads.clear();
    generation.abort();
    generation = new AbortController();
    for (const job of jobs.values()) job.resolve();
    jobs.clear();
    for (const controller of aheadByDocument.values()) controller.abort();
    aheadByDocument.clear();
    passive.clear();
    nearby.clear();
    usage = new BatchUsage();
    listingLoad = undefined;
    listingRetryAt = 0;
    retryAt = 0;
    failedUntil = 0;
    retryCards.clear();
    base = nextBase;
    usesDefault = nextUsesDefault;
    session = nextSession;
    await persistDeferred();
    await store.saveConnection({ base, usesDefault, session });
    await chrome.storage.local.set({
      [SERVICES_STATE_KEY]: crypto.randomUUID(),
    });
  }

  async function call(
    url: string,
    route: string,
    signal: AbortSignal,
    token?: string,
    data?: unknown,
    method = data === undefined ? "GET" : "POST",
    etag?: string,
    reportVersions?: string,
  ) {
    increment("Services requests");
    return fetch(url + route, {
      method,
      headers: {
        "X-KosMore-Version": chrome.runtime.getManifest().version,
        ...(reportVersions && { "X-KosMore-Reports": reportVersions }),
        ...(etag && { "If-None-Match": etag }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(data !== undefined && { "Content-Type": "application/json" }),
      },
      ...(data !== undefined && { body: JSON.stringify(data) }),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal:
        reportVersions !== undefined
          ? signal
          : AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
  }

  const base64url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

  async function clearPendingLink() {
    if (!pendingLink) return;
    await chrome.storage.session.remove(PENDING_LINK_KEY);
    pendingLink = undefined;
    await chrome.declarativeNetRequest?.updateSessionRules({
      removeRuleIds: [CALLBACK_RULE_ID],
    });
  }

  async function savePendingLink(link: PendingLink) {
    await chrome.storage.session.set({ [PENDING_LINK_KEY]: link });
    pendingLink = link;
  }

  async function startLink(target: string, inviteCode: string | undefined, signal: AbortSignal) {
    const verifier = random(),
      state = random();
    const digest = async (value: string) =>
      base64url(
        new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
      );
    const inviteHash = inviteCode ? await digest(inviteCode) : undefined;
    const existing = pendingLink;
    if (
      existing &&
      existing.target === target &&
      existing.expiresAt > Date.now() &&
      (!inviteCode || existing.inviteHash === inviteHash)
    )
      return existing;
    await clearPendingLink();
    const expiresAt = Date.now() + 10 * 60_000;
    const redirectUri = chrome.identity.getRedirectURL("kosmore-services");
    const handoffChallenge = await digest(verifier);
    const start = await call(target, "/v1/connect/start", signal, undefined, {
      redirectUri,
      handoffChallenge,
      state,
      ...(inviteCode && { inviteCode }),
    });
    if (!start.ok) {
      if (object(await start.json().catch(() => ({}))).error === "invite_unavailable")
        throw new Error("This invite is unavailable. Ask the administrator for a new code.");
      throw new Error(`Services could not start account linking (HTTP ${start.status}).`);
    }
    const authorization = new URL(object(await start.json()).authorizationUrl as string);
    if (
      authorization.origin !== "https://kosmora.io" ||
      authorization.username ||
      authorization.password
    )
      throw new Error("Services returned an unexpected Kosmora authorization URL.");
    return {
      target,
      verifier,
      state,
      authorizationUrl: authorization.href,
      expiresAt,
      inviteHash,
    };
  }

  async function connect(rawBase: string, inviteCode?: string, copy = false) {
    const target = servicesBase(rawBase);
    if (copy && !chrome.declarativeNetRequest?.updateSessionRules)
      throw new Error("This browser cannot receive a sign-in link in another tab.");
    if (
      !(await chrome.permissions.contains({
        origins: [servicesPermission(target)],
      }))
    )
      throw new Error("Allow access to the Services host before connecting.");
    linking?.abort();
    const attempt = new AbortController();
    linking = attempt;
    const link = await serialize(async () => {
      attempt.signal.throwIfAborted();
      if (base !== target) await replace(target, undefined, target === defaultBase);
      const signal = AbortSignal.any([attempt.signal, generation.signal]);
      const flow = await startLink(target, inviteCode?.trim(), signal);
      signal.throwIfAborted();
      if (copy) {
        // Route only the top-level callback for this pending sign-in.
        const callbackHost = chrome.runtime.id + "\\.chromiumapp\\.org";
        await savePendingLink(flow);
        await chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds: [CALLBACK_RULE_ID],
          addRules: [
            {
              id: CALLBACK_RULE_ID,
              action: {
                type: chrome.declarativeNetRequest.RuleActionType.REDIRECT,
                redirect: {
                  regexSubstitution: chrome.runtime.getURL("link-complete.html") + "#\\1",
                },
              },
              condition: {
                regexFilter: `^https://${callbackHost}/kosmore-services\\?((code|error)=[A-Za-z0-9_-]+&state=${flow.state})$`,
                isUrlFilterCaseSensitive: true,
                resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
              },
            },
          ],
        });
      } else {
        await clearPendingLink();
      }
      return flow;
    });
    if (copy) return { url: link.authorizationUrl };
    const signal = AbortSignal.any([attempt.signal, generation.signal]);
    signal.throwIfAborted();
    let redirect: string | undefined;
    try {
      redirect = await chrome.identity.launchWebAuthFlow({
        url: link.authorizationUrl,
        interactive: true,
      });
    } catch (error) {
      if (/couldn.t create a browser window/i.test(messageOf(error))) {
        await serialize(async () => {
          signal.throwIfAborted();
          await savePendingLink(link);
        });
        throw new Error(
          "The browser could not open the sign-in window. Choose Copy Link to continue in another tab.",
        );
      }
      throw error;
    }
    if (!redirect) throw new Error("Kosmora did not complete account linking.");
    return finishLink(link, redirect, signal);
  }

  async function finishCopiedLink(query: string) {
    const { link, signal } = await serialize(async () => {
      const link = pendingLink;
      if (!link || link.target !== base || link.expiresAt <= Date.now())
        throw new Error(
          "This link has expired or has already been used. Return to KosMore Settings.",
        );
      const states = new URLSearchParams(query).getAll("state");
      if (states.length !== 1 || states[0] !== link.state)
        throw new Error("This callback does not match the link from KosMore Settings.");
      await clearPendingLink();
      const attempt = (linking ??= new AbortController());
      return {
        link,
        signal: AbortSignal.any([attempt.signal, generation.signal]),
      };
    });
    return finishLink(
      link,
      chrome.identity.getRedirectURL("kosmore-services") + "?" + query,
      signal,
    );
  }

  async function finishLink(link: PendingLink, redirect: string, signal: AbortSignal) {
    const { target, verifier, state } = link;
    const redirectUri = chrome.identity.getRedirectURL("kosmore-services");
    const callback = new URL(redirect);
    const code = callback.searchParams.get("code");
    if (
      callback.origin + callback.pathname !== redirectUri ||
      callback.hash ||
      callback.searchParams.getAll("state").length !== 1 ||
      callback.searchParams.get("state") !== state
    )
      throw new Error("Kosmora returned an invalid account-linking callback.");
    const callbackError = callback.searchParams.get("error");
    if (callbackError === "whitelist_required")
      throw new Error(
        "Approval required. Enter a tester invite or ask the administrator for access.",
      );
    if (callbackError === "invite_unavailable")
      throw new Error("This invite is unavailable. Ask the administrator for a new code.");
    if (
      !code ||
      callback.searchParams.has("error") ||
      callback.searchParams.getAll("code").length !== 1
    )
      throw new Error("Kosmora account linking was declined or failed.");
    const exchange = await call(target, "/v1/connect/exchange", signal, undefined, {
      code,
      handoffVerifier: verifier,
    });
    if (!exchange.ok)
      throw new Error(`Services could not complete account linking (HTTP ${exchange.status}).`);
    const credentials = object(await exchange.json());
    const token = credentials.accessToken;
    const expiresAt = Date.parse(String(credentials.expiresAtUtc));
    if (
      typeof token !== "string" ||
      !token ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    )
      throw new Error("Services returned an invalid session.");
    const me = await call(target, "/v1/me", signal, token);
    if (!me.ok)
      throw new Error(`Services could not verify the linked account (HTTP ${me.status}).`);
    const profile = object(await me.json());
    if (typeof profile.id !== "string" || !/^[a-f0-9]{24}$/.test(profile.id))
      throw new Error("Services returned an invalid player identity.");
    signal.throwIfAborted();
    const playerId = profile.id;
    return serialize(async () => {
      signal.throwIfAborted();
      await replace(target, {
        token,
        expiresAt,
        scopes: Array.isArray(credentials.scopes) ? credentials.scopes : undefined,
        playerId,
        handle: typeof profile.handle === "string" ? profile.handle : undefined,
      });
      history.schedule();
      return status();
    });
  }

  const key = (url: string, id: string) => JSON.stringify([url, id]);
  const privateKey = (url: string, player: string, id: string) => JSON.stringify([url, player, id]);

  async function snapshot(id: string, account?: string): Promise<CardView> {
    const current = session,
      url = base,
      signal = generation.signal;
    const { retention, freshness } = await policy;
    const record = await store.get("cards", key(url, id));
    const privateRows =
      account &&
      current &&
      !current.blocked &&
      current.handle?.toLowerCase() === account &&
      current.expiresAt > Date.now()
        ? await Promise.all(
            ["all", id].map((resource) =>
              store.get("listings", privateKey(url, current.playerId, resource)),
            ),
          )
        : [];
    const mine = privateRows
      .filter((row): row is CachedListings => !!row && (row.freshUntil ?? 0) > Date.now())
      .sort((a, b) => (b.startedAt ?? b.fetchedAt) - (a.startedAt ?? a.fetchedAt))[0];
    signal.throwIfAborted();
    const now = Date.now();
    const until = record ? Math.min(record.fetchedAt + freshness, record.freshUntil) : 0;
    const listings = mine?.listings.filter(
      (entry) => entry.subjectId === id && Date.parse(entry.endsAt) > now,
    );
    if (!record || record.fetchedAt <= now - retention || (record.missing && until <= now))
      return {
        stale: true,
        until: 0,
        listings,
        listingsAsOf: mine?.startedAt ?? mine?.fetchedAt,
        listingsUntil: mine?.freshUntil,
        accessBlocked: current?.blocked,
      };
    return {
      accessBlocked: current?.blocked,
      sampledAt: now,
      fetchedAt: record.fetchedAt,
      card: record.card,
      missing: record.missing,
      stale: until <= now,
      until,
      listings,
      listingsAsOf: mine?.startedAt ?? mine?.fetchedAt,
      listingsUntil: mine?.freshUntil,
    };
  }

  // Send IDs only. Tabs read already validated values from the local cache.
  async function validationSettled(ids: string[], receivedAt: number) {
    if (!ids.length) return;
    const tabs = await chrome.tabs.query({ url: "https://kosmora.io/*" });
    await Promise.allSettled(
      tabs.flatMap((tab) =>
        tab.id === undefined
          ? []
          : [
              chrome.tabs.sendMessage(
                tab.id,
                { op: "servicesValidation", ids, receivedAt },
                { frameId: 0 },
              ),
            ],
      ),
    );
  }

  async function notify(ids: string[], firstFetchedAt: Record<string, number>) {
    void chrome.runtime
      .sendMessage({ op: "policyObservationsChanged", account: "", ids })
      .catch(() => {});
    const tabs = await chrome.tabs.query({ url: "https://kosmora.io/*" });
    for (let start = 0; start < ids.length; start += 100) {
      const message = {
        op: "servicesCardsChanged",
        ids: ids.slice(start, start + 100),
        firstFetchedAt,
      };
      await Promise.allSettled(
        tabs.flatMap((tab) =>
          tab.id === undefined ? [] : [chrome.tabs.sendMessage(tab.id, message, { frameId: 0 })],
        ),
      );
    }
  }

  async function accessDenied(
    response: Response,
    url: string,
    linked: Session,
    signal: AbortSignal,
  ) {
    if (response.status !== 401 && response.status !== 403) return false;
    await serialize(async () => {
      if (!signal.aborted && session === linked) {
        await replace(url, response.status === 403 ? { ...linked, blocked: true } : undefined);
      }
    });
    return true;
  }

  async function privateListings(account: string | undefined) {
    const linked = session,
      url = base,
      signal = generation.signal;
    if (
      !linked ||
      !account ||
      linked.handle?.toLowerCase() !== account ||
      linked.blocked ||
      linked.expiresAt <= Date.now() ||
      (linked.scopes && !linked.scopes.includes("listings"))
    )
      return;
    const cacheKey = privateKey(url, linked.playerId, "all");
    const cached = await store.get("listings", cacheKey);
    signal.throwIfAborted();
    if ((cached?.freshUntil ?? 0) > Date.now() || Math.max(listingRetryAt, retryAt) > Date.now())
      return;
    if (listingLoad) return listingLoad;
    const pending = (async () => {
      const startedAt = Date.now();
      const response = await call(url, "/v1/me/listings", signal, linked.token);
      if (
        response.status === 403 &&
        (
          await response
            .clone()
            .json()
            .catch(() => ({}))
        )?.error === "scope_missing"
      ) {
        await serialize(async () => {
          if (!signal.aborted && session === linked)
            await replace(url, {
              ...linked,
              scopes: (linked.scopes ?? ["identity"]).filter((scope) => scope !== "listings"),
            });
        });
        return;
      }
      if (await accessDenied(response, url, linked, signal)) return;
      if (!response.ok) {
        listingRetryAt = Date.now() + retryDelay(response.headers.get("Retry-After"));
        if (response.status === 429) retryAt = listingRetryAt;
        return;
      }
      const rows = object(await response.json()).auctions;
      if (!Array.isArray(rows)) throw new Error("Invalid listing snapshot.");
      const listings = rows.flatMap((raw) => {
        const id = object(object(raw).card).id;
        if (!validCardId(id)) throw new Error("Invalid listing card.");
        return parseServicesListings([raw], id).map((row) => ({
          ...row,
          subjectId: id,
        }));
      });
      const now = Date.now();
      const expiry = Date.parse(response.headers.get("X-KosMore-Fresh-Until") ?? "");
      await store.save(
        [],
        [
          {
            key: cacheKey,
            startedAt,
            fetchedAt: now,
            freshUntil: Number.isFinite(expiry) ? expiry : now + 60_000,
            listings,
          },
        ],
        signal,
      );
      const affected = new Set(
        [...(cached?.listings ?? []), ...listings].flatMap((row) =>
          row.subjectId ? [row.subjectId] : [],
        ),
      );
      if (affected.size && JSON.stringify(cached?.listings) !== JSON.stringify(listings))
        void notify([...affected], {}).catch(() => {});
    })()
      .catch((error) => {
        if (!signal.aborted) listingRetryAt = Date.now() + 15_000;
        throw error;
      })
      .finally(() => {
        if (listingLoad === pending) listingLoad = undefined;
      });
    listingLoad = pending;
    return pending;
  }

  async function refresh(
    ids: string[],
    url: string,
    linked: Session,
    signal: AbortSignal,
    includeMyListings: boolean,
  ) {
    const startedAt = Date.now();
    const response = await call(url, "/v1/cards/details", signal, linked.token, {
      ids: [...ids].sort((a, b) => a.length - b.length || a.localeCompare(b)),
      includeMyListings,
      ...(includeMyListings && { preferScopedBatch: true }),
    });
    if (await accessDenied(response, url, linked, signal)) return;
    if (!response.ok) {
      retryAt = Date.now() + retryDelay(response.headers.get("Retry-After"));
      failedUntil = response.status === 429 ? 0 : retryAt;
      return;
    }
    const data = object(await response.json());
    if (includeMyListings && data.myListingsStatus === "scope-missing")
      listingRetryAt = linked.expiresAt;
    if (!Array.isArray(data.cards)) throw new Error("Invalid Services batch.");
    signal.throwIfAborted();
    const wanted = new Set(ids);
    const changed: string[] = [];
    const firstFetchedAt: Record<string, number> = {};
    const cards: CachedCard[] = [];
    const privateRows: CachedListings[] = [];
    const privateIds = new Set<string>();
    const now = Date.now();
    const retry = now + retryDelay(response.headers.get("Retry-After"), data.retryAfterSeconds);
    const existing = await store.getCards(ids.map((id) => key(url, id)));
    const previous = new Map(ids.map((id, index) => [id, existing[index]]));
    for (const raw of data.cards) {
      try {
        const row = object(raw);
        const id = row.id;
        if (!validCardId(id) || !wanted.delete(id)) continue;
        if (
          includeMyListings &&
          data.myListingsStatus === "fresh" &&
          Array.isArray(row.myListings)
        ) {
          const until = Date.parse(String(data.myListingsFreshUntilUtc));
          privateIds.add(id);
          privateRows.push({
            key: privateKey(url, linked.playerId, id),
            startedAt,
            fetchedAt: now,
            freshUntil: Number.isFinite(until) ? until : now + 60_000,
            listings: parseServicesListings(row.myListings, id).map((item) => ({
              ...item,
              subjectId: id,
            })),
          });
        }
        if (includeMyListings && data.myListingsStatus === "unavailable")
          listingRetryAt = Math.max(listingRetryAt, retry);
        if (row.status !== "fresh" && row.status !== "stale" && row.status !== "notFound") {
          retryCards.set(id, retry);
          continue;
        }
        const fetchedAt = Date.parse(String(row.fetchedAtUtc));
        const freshUntil = Date.parse(String(row.freshUntilUtc));
        if (!Number.isFinite(fetchedAt) || !Number.isFinite(freshUntil) || freshUntil < fetchedAt)
          throw new Error("Invalid Services cache timestamps.");
        if (row.status === "stale") retryCards.set(id, retry);
        const cardKey = key(url, id);
        const old = previous.get(id);
        if (
          old &&
          (old.fetchedAt > fetchedAt ||
            (old.fetchedAt === fetchedAt && old.freshUntil >= freshUntil))
        )
          continue;
        const record =
          row.status === "notFound"
            ? { key: cardKey, fetchedAt, freshUntil, missing: true }
            : {
                key: cardKey,
                fetchedAt,
                freshUntil: row.status === "stale" ? Math.min(freshUntil, now) : freshUntil,
                card: parseServicesCard(row.details, id),
              };
        if (old?.card && record.card) {
          for (const finish of FINISHES) {
            const market = record.card.markets[finish];
            record.card.markets[finish] = resolveMarket(
              finish,
              old.card.markets[finish],
              old.fetchedAt,
              { history: market, at: fetchedAt },
            )!;
          }
        }
        cards.push(record);
        if (
          !old ||
          old.missing !== record.missing ||
          JSON.stringify(old.card) !== JSON.stringify(record.card)
        )
          changed.push(id);
        if (!old) firstFetchedAt[id] = fetchedAt;
      } catch {
        if (validCardId(raw?.id)) retryCards.set(raw.id, retry);
      }
    }
    for (const id of wanted) retryCards.set(id, retry);
    signal.throwIfAborted();
    await Promise.all(
      privateRows.map(async (row) => {
        const previous = await store.get("listings", row.key);
        if (previous && JSON.stringify(previous.listings) === JSON.stringify(row.listings))
          privateIds.delete(JSON.parse(row.key)[2]);
      }),
    );
    await store.save(cards, privateRows, signal);
    signal.throwIfAborted();
    const unchanged = cards.filter(
      (row) =>
        row.card &&
        row.freshUntil > now &&
        previous.get(row.card.id)?.card &&
        !changed.includes(row.card.id),
    );
    if (unchanged.length) increment("Unchanged price validations", unchanged.length);
    const affected = [...new Set([...changed, ...privateIds])];
    if (affected.length) void notify(affected, firstFetchedAt).catch(() => {});
    return { affected, receivedAt: now };
  }

  async function flush() {
    flushing = true;
    try {
      while (jobs.size) {
        for (const [id, job] of jobs) {
          if (!wanted(job)) {
            jobs.delete(id);
            job.resolve();
          }
        }
        if (!jobs.size) break;
        const { selected, includeMyListings, restricted } = selectBatch(jobs);
        let outcome: Awaited<ReturnType<typeof refresh>>;
        const current = session,
          signal = generation.signal,
          url = base;
        try {
          signal.throwIfAborted();
          if (
            current &&
            !current.blocked &&
            current.expiresAt > Date.now() &&
            retryAt <= Date.now()
          ) {
            // An observation or deferred ID can outlive the miss that queued it.
            const demanded = selected.map(([id]) => id);
            const canFill = !includeMyListings && selected.some(([, job]) => !job.background);
            const supplemental = canFill ? nearby.forDemand(demanded) : [];
            const spare = new Set(supplemental);
            if (canFill && !restricted) {
              if (deferred) spare.add(deferred);
              for (const id of passive) spare.add(id);
            }
            const candidates = [...spare].filter(
              (id) => !jobs.has(id) && (retryCards.get(id) ?? 0) <= Date.now(),
            );
            const missing = new Set(await staleCards([...demanded, ...candidates], url));
            signal.throwIfAborted();
            const active = demanded.filter((id) => missing.has(id) && wanted(jobs.get(id)!));
            const fillStart = active.length;
            if (active.length && active.length < BATCH_SIZE) {
              const currentNearby = new Set(nearby.forDemand(demanded));
              for (const id of candidates) {
                if (
                  !missing.has(id) ||
                  jobs.has(id) ||
                  (!currentNearby.has(id) && (restricted || (!passive.has(id) && id !== deferred)))
                )
                  continue;
                passive.delete(id);
                addJob(id, false, { background: true });
                selected.push([id, jobs.get(id)!]);
                active.push(id);
                if (active.length === BATCH_SIZE) break;
              }
            }
            if (
              deferred &&
              (active.includes(deferred) ||
                (!missing.has(deferred) && candidates.includes(deferred)))
            )
              await persistDeferred();
            signal.throwIfAborted();
            if (active.length) {
              usage.record(active, active.slice(fillStart));
              // Private demand can join the same card during the asynchronous cache check.
              // Only promote a batch when every selected ID needs private data.
              const withListings =
                includeMyListings || active.every((id) => jobs.get(id)?.privateDemand);
              outcome = await refresh(active, url, current, signal, withListings);
            }
          }
        } catch {
          if (!signal.aborted) failedUntil = retryAt = Date.now() + 15_000;
        } finally {
          for (const [id, job] of selected) {
            if (jobs.get(id) === job) jobs.delete(id);
            job.resolve();
          }
          if (!signal.aborted) {
            const settled = selected
              .map(([id]) => id)
              .filter((id) => !outcome?.affected.includes(id));
            void validationSettled(settled, outcome?.receivedAt ?? Date.now()).catch(() => {});
          }
        }
      }
    } finally {
      flushing = false;
    }
  }

  function enqueue(id: string, privateDemand: boolean, options: QueueOptions = {}) {
    if (
      !session ||
      session.blocked ||
      session.expiresAt <= Date.now() ||
      retryAt > Date.now() ||
      (retryCards.get(id) ?? 0) > Date.now()
    )
      return;
    passive.delete(id);
    return addJob(id, privateDemand, options);
  }

  function addJob(
    id: string,
    privateDemand: boolean,
    { interactive = false, background = false, scoped = false, interest }: QueueOptions = {},
  ) {
    const existing = jobs.get(id);
    if (existing) {
      existing.interactive ||= interactive;
      existing.privateDemand ||= privateDemand;
      existing.background &&= background;
      existing.scoped ||= scoped;
      if (interest) existing.interests?.add(interest);
      else existing.interests = undefined;
      return existing.promise;
    }
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    jobs.set(id, {
      promise,
      resolve,
      interactive,
      privateDemand,
      background,
      scoped,
      interests: interest && new Set([interest]),
    });
    if (!flushing && timer === undefined)
      timer = setTimeout(() => {
        timer = undefined;
        void flush().catch(() => {});
      }, 35);
    return promise;
  }

  async function staleCards(ids: string[], url: string) {
    const { freshness } = await policy;
    const records = await store.getCards(ids.map((id) => key(url, id)));
    const now = Date.now();
    return ids.filter((_, index) => {
      const row = records[index];
      return !row || Math.min(row.freshUntil, row.fetchedAt + freshness) <= now;
    });
  }

  async function readCards(
    ids: string[],
    account: string | undefined,
    observed: boolean,
    cacheOnly = false,
    privateDemand = false,
    prefetch = false,
    collection = false,
    waitForRefresh = false,
    interactive = false,
  ) {
    if (session && session.expiresAt <= Date.now())
      await serialize(async () => {
        if (session && session.expiresAt <= Date.now()) await replace(base);
      });
    if (!base) return {};
    const signal = generation.signal;
    if (observed || prefetch) {
      if (!session || session.blocked || (prefetch && retryAt > Date.now())) return {};
      const missing = await staleCards([...new Set(ids)], base);
      signal.throwIfAborted();
      if (prefetch) {
        await Promise.all(missing.map((id) => enqueue(id, false, { background: true })));
        return {};
      }
      for (const id of missing) {
        if (jobs.has(id)) continue;
        passive.add(id);
        if (passive.size > 500) passive.delete(passive.values().next().value!);
      }
      if (!deferred && passive.size) await persistDeferred(passive.values().next().value);
      return {};
    }
    const { retention } = await policy;
    const now = Date.now();
    if (now - lastPrune >= 60 * 60_000) {
      lastPrune = now;
      for (const [id, after] of retryCards) if (after <= now) retryCards.delete(id);
      void store.prune(now - retention).catch(() => {});
    }
    const result: Record<string, CardView> = {};
    const unique = [...new Set(ids)];
    if (!cacheOnly) usage.demand(unique);
    const privateAllowed =
      privateDemand &&
      account !== undefined &&
      session?.handle?.toLowerCase() === account &&
      !session.blocked &&
      (!session.scopes || session.scopes.includes("listings"));
    // Stage the whole selection before enqueueing so IDB timing or mixed private
    // cache hits cannot split a Sell Several haul across card-detail requests.
    if (waitForRefresh) {
      const views = await Promise.all(unique.map((id) => snapshot(id, account)));
      signal.throwIfAborted();
      const stale = unique.filter((id, i) => {
        result[id] = views[i];
        return views[i].stale;
      });
      const includeMine =
        !!privateAllowed &&
        listingRetryAt <= Date.now() &&
        stale.some((id) => result[id].listings === undefined);
      await Promise.all(stale.map((id) => enqueue(id, includeMine, { scoped: true })));
      signal.throwIfAborted();
      await Promise.all(
        stale.map(async (id) => {
          result[id] = await snapshot(id, account);
        }),
      );
    }
    await Promise.all(
      unique.map(async (id) => {
        let view = result[id] ?? (await snapshot(id, account));
        signal.throwIfAborted();
        const wantsMine = privateAllowed && view.listings === undefined;
        if (view.stale && !cacheOnly && !waitForRefresh) {
          const pending = enqueue(id, wantsMine && listingRetryAt <= Date.now(), {
            interactive,
            scoped: collection,
          });
          if (wantsMine || !view.card) {
            await pending;
            signal.throwIfAborted();
            view = await snapshot(id, account);
          }
        }
        if (wantsMine && !view.missing && view.listings === undefined) {
          try {
            await privateListings(account);
          } catch (error) {
            // Preserve the independently usable public auction price.
            if (!view.card || signal.aborted) throw error;
          }
          signal.throwIfAborted();
          view = await snapshot(id, account);
        }
        const after = Math.max(retryAt, retryCards.get(id) ?? 0);
        view.sampledAt ??= Date.now();
        view.status = !view.stale
          ? "fresh"
          : jobs.has(id)
            ? "pending"
            : failedUntil > view.sampledAt
              ? "failed"
              : after > view.sampledAt
                ? "deferred"
                : "failed";
        if (after > view.sampledAt) view.retryAt = after;
        result[id] = view;
      }),
    );
    const samples = await marketSamples(unique).catch(() => []);
    samples.forEach((rows, index) => {
      if (rows.length) result[unique[index]].samples = rows;
    });
    signal.throwIfAborted();
    return result;
  }

  const fusionReads = new Map<string, Promise<unknown>>();
  async function fusionData(
    account: string,
    daily: boolean,
    packTools: boolean,
    chaseIds?: string[],
  ) {
    const linked = session,
      signal = generation.signal,
      config = await readFocusSettings();
    const focus = config.focusAccounts?.[account];
    if (packTools || chaseIds !== undefined) {
      if (!config.packOpeningsEnabled || (chaseIds !== undefined && !focus?.chase))
        throw Error("Enable Pack Openings and the requested tools for this player.");
    } else if (!config.fusionSettingsEnabled || !focus?.enabled)
      throw Error("Enable Focus recommendations during Fusion for the linked player.");
    if (!linked || linked.expiresAt <= Date.now() || linked.handle?.toLowerCase() !== account)
      throw Error("Connect this player to KosMore Services for recommendations.");
    if (linked.blocked) throw Error("KosMore Services access is blocked. Check Settings.");
    signal.throwIfAborted();
    if (chaseIds !== undefined) {
      if (!Array.isArray(chaseIds) || chaseIds.length > 100 || !chaseIds.every(validCardId))
        throw Error("Invalid chase cards.");
      const views = await readCards(chaseIds, account, false, false, false, false, false, true);
      signal.throwIfAborted();
      return Object.values(views).flatMap(({ card, stale }) =>
        card && !stale
          ? [
              {
                id: card.id,
                name: card.name,
                rarity: card.rarity,
                families: card.families.map((f) => f.id),
                familyNames: Object.fromEntries(card.families.map((f) => [f.id, f.name])),
                quests: card.quests,
              },
            ]
          : [],
      );
    }
    const key = "kosmore.fusionSnapshot." + (daily ? "prices" : "catalog");
    const running = fusionReads.get(key);
    if (running) return running;
    const work = (async () => {
      const cache = (await chrome.storage.local.get(key))[key] as
        { account: string; base: string; until: number; etag?: string; value: unknown } | undefined;
      const valid =
        cache?.account === account &&
        cache.base === base &&
        (!daily || (cache.value as { reportDate: string }).reportDate === yesterday());
      signal.throwIfAborted();
      if (valid && cache.until > Date.now()) {
        try {
          return daily
            ? validatePrices(cache.value as Parameters<typeof validatePrices>[0])
            : validateCatalog(cache.value as Parameters<typeof validateCatalog>[0]);
        } catch {
          cache.etag = undefined;
        }
      }
      const response = await call(
        base,
        "/v1/fusion/" + (daily ? "quest-prices/yesterday" : "family-catalog"),
        signal,
        linked.token,
        undefined,
        "GET",
        valid ? cache.etag : undefined,
      );
      if (!response.ok && response.status !== 304) {
        if (response.status === 401 || response.status === 403)
          throw Error("Check this player's KosMore Services connection in Settings.");
        if (response.status === 429)
          throw Error("KosMore Services request limit reached. Try again later.");
        if (!daily && response.status === 503) {
          const detail = await response.json().catch(() => null);
          if (detail?.error === "catalog_preparing")
            throw Error(
              "KosMore Services is preparing the family catalog. Retry in a few seconds.",
            );
        }
        throw Error(
          daily
            ? "Yesterday’s plain sale report is unavailable."
            : "Could not load the family catalog (HTTP " +
                response.status +
                "). You can still change focuses manually.",
        );
      }
      const raw = response.status === 304 && valid ? cache.value : await response.json();
      const value = daily ? validatePrices(raw) : validateCatalog(raw);
      signal.throwIfAborted();
      await chrome.storage.local
        .set({
          [key]: {
            base,
            account,
            until: Date.now() + (daily ? 300000 : 3600000),
            etag:
              response.headers.get("ETag") ?? (response.status === 304 ? cache?.etag : undefined),
            value,
          },
        })
        .catch(() => {});
      return value;
    })();
    fusionReads.set(key, work);
    try {
      return await work;
    } finally {
      if (fusionReads.get(key) === work) fusionReads.delete(key);
    }
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !message || typeof message.requestId !== "string")
      return false;
    const options = sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html");
    const linkPage =
      sender.frameId === 0 &&
      sender.tab &&
      sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("link-complete.html");
    const game =
      sender.tab && sender.frameId === 0 && sender.url?.startsWith("https://kosmora.io/");
    if (
      !(
        options &&
        [
          "fusionCatalog",
          "fusionPrices",
          "fusionChases",
          "servicesBatchUsage",
          "servicesStatus",
          "servicesRetry",
          "servicesSave",
          "servicesConnect",
          "servicesCopyLink",
          "servicesDisconnect",
          "servicesEraseHistory",
          "reportState",
          "reportClear",
        ].includes(message.op)
      ) &&
      !(linkPage && message.op === "servicesFinishLink") &&
      !(
        game &&
        [
          "fusionChases",
          "fusionCatalog",
          "fusionPrices",
          "servicesPreviewName",
          "servicesNearby",
          "reportState",
          "reportDay",
          "reportRefresh",
          "reportOpen",
          "servicesRead",
          "servicesObserve",
          "servicesPrefetch",
          "servicesPeek",
          "servicesCollectionVisible",
          "servicesCollectionAhead",
        ].includes(message.op)
      )
    )
      return false;
    void ready
      .then(async () => {
        switch (message.op) {
          case "fusionChases":
            if (!Array.isArray(message.ids)) throw Error("Invalid chase cards.");
            return fusionData(message.account, false, options, message.ids);
          case "fusionCatalog":
          case "fusionPrices":
            return fusionData(
              message.account,
              message.op === "fusionPrices",
              options || /^\/(packs|families)\/?$/.test(new URL(sender.url!).pathname),
            );
          case "reportOpen":
          case "reportState":
          case "reportRefresh":
          case "reportClear":
          case "reportDay":
            return reports.handle(message.op, message.day);
          case "servicesBatchUsage":
            if (message.reset) usage = new BatchUsage();
            return usage.snapshot();
          case "servicesPreviewName":
            return session?.handle &&
              !session.blocked &&
              session.expiresAt > Date.now() &&
              session.handle.toLowerCase() === message.account
              ? session.handle
              : null;
          case "servicesStatus":
            if (session && session.expiresAt <= Date.now())
              await serialize(async () => {
                if (session && session.expiresAt <= Date.now()) await replace(base);
              });
            return status();
          case "servicesRetry":
            return serialize(async () => {
              const linked = session;
              if (!linked?.blocked) return status();
              const response = await call(base, "/v1/me", generation.signal, linked.token);
              if (response.status === 401) await replace(base);
              else if (response.ok) await replace(base, { ...linked, blocked: false });
              else if (response.status !== 403)
                throw new Error("Services is temporarily unavailable.");
              return status();
            });
          case "servicesSave": {
            if (typeof message.base !== "string") throw new Error("Invalid Services URL.");
            const next = message.base ? servicesBase(message.base) : defaultBase;
            if (next !== base) linking?.abort();
            return serialize(async () => {
              const inherit = next === defaultBase;
              if (next !== base) await replace(next, undefined, inherit);
              else if (usesDefault !== inherit) {
                await store.saveConnection({ base, session, usesDefault: inherit }, false);
                usesDefault = inherit;
              }
              return status();
            });
          }
          case "servicesFinishLink":
            if (typeof message.query !== "string" || message.query.length > 1024)
              throw new Error("Invalid account-linking callback.");
            return finishCopiedLink(message.query);
          case "servicesConnect":
          case "servicesCopyLink":
            if (typeof message.base !== "string") throw new Error("Invalid Services URL.");
            return connect(
              message.base,
              typeof message.inviteCode === "string" ? message.inviteCode : undefined,
              message.op === "servicesCopyLink",
            );
          case "servicesEraseHistory":
            if (typeof message.playerId !== "string" || typeof message.base !== "string")
              throw new Error("Confirm the linked account.");
            await history.erase(message.playerId, message.base);
            return status();
          case "servicesDisconnect":
            linking?.abort();
            return serialize(async () => {
              const previous = session,
                url = base;
              await replace(url);
              if (previous && previous.expiresAt > Date.now()) {
                const response = await call(
                  url,
                  "/v1/disconnect",
                  generation.signal,
                  previous.token,
                  {},
                );
                if (!response.ok && response.status !== 401)
                  throw new Error(
                    "Disconnected locally. Services could not revoke the previous session.",
                  );
              }
              return status();
            });
          case "servicesNearby": {
            if (
              !Array.isArray(message.ids) ||
              message.ids.length > 200 ||
              !message.ids.every(validCardId)
            )
              throw new Error("Invalid nearby card candidates.");
            nearby.update(sender.documentId ?? String(sender.tab?.id), message.ids);
            return [];
          }
          case "servicesCollectionAhead": {
            if (
              !Array.isArray(message.ids) ||
              message.ids.length > BATCH_SIZE ||
              !message.ids.every(validCardId)
            )
              throw new Error("Invalid collection card request.");
            const ids = new Set<string>(message.ids);
            const document = sender.documentId ?? String(sender.tab?.id);
            aheadByDocument.get(document)?.abort();
            aheadByDocument.delete(document);
            if (!ids.size) return [];
            const controller = new AbortController();
            aheadByDocument.set(document, controller);
            try {
              await Promise.all(
                [...ids].map((id) =>
                  enqueue(id, false, {
                    scoped: true,
                    background: true,
                    interest: controller.signal,
                  }),
                ),
              );
            } finally {
              if (aheadByDocument.get(document) === controller) aheadByDocument.delete(document);
            }
            return [];
          }
          case "servicesCollectionVisible": {
            if (
              !Array.isArray(message.ids) ||
              message.ids.length > BATCH_SIZE ||
              !message.ids.every(validCardId)
            )
              throw new Error("Invalid collection card request.");
            const ids = [...new Set<string>(message.ids)];
            const signal = generation.signal;
            usage.demand(ids);
            const misses = new Set(await staleCards(ids, base));
            signal.throwIfAborted();
            for (const id of misses) enqueue(id, false, { scoped: true });
            return ids.filter((id) => !misses.has(id));
          }
          default:
            if (
              !Array.isArray(message.ids) ||
              message.ids.length > 500 ||
              !message.ids.every(validCardId)
            )
              throw new Error("Invalid card request.");
            return readCards(
              message.ids,
              typeof message.account === "string" && /^[a-z0-9_]{1,24}$/.test(message.account)
                ? message.account
                : undefined,
              message.op === "servicesObserve",
              message.op === "servicesPeek",
              message.op === "servicesRead" && message.includeMyListings === true,
              message.op === "servicesPrefetch",
              message.collection === true,
              message.op === "servicesRead" && message.waitForRefresh === true,
              message.op === "servicesRead" && message.interactive === true,
            );
        }
      })
      .then(
        (data) => respond({ requestId: message.requestId, ok: true, data }),
        (error) =>
          respond({
            requestId: message.requestId,
            ok: false,
            error: messageOf(error),
          }),
      );
    return true;
  });
  return history;
}
