import { listingCopyId } from "./kosmora/my-listings";
import { parseHistory, parseInsights, parseOpening } from "./kosmora/contracts";
import { validCardId } from "./shared/services";
import { finishOf } from "./shared/sale-observations";
import { targetCopy, type PricingCopy } from "./shared/pricing-card";
import type {
  CardInsights,
  MarketSale,
  MarketHistory,
  OpeningCard,
} from "./shared/types";
import { validFinish } from "./shared/sale-status";

type ObservationSource =
  "collection detail" | "collection grid" | "pack opening";
interface CollectionRecord {
  source?: ObservationSource;
  fieldSources?: Partial<Record<keyof PricingCopy, ObservationSource>>;
  nativeTimes?: Record<string, number>;
  account: string;
  subject: string;
  key: string;
  at: number;
  native?: CardInsights;
  target?: PricingCopy;
  fieldTimes?: Partial<Record<keyof PricingCopy, number>>;
}
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("kosmore.pricing-collection", 3);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("observed")) {
        const store = req.result.createObjectStore("observed", {
          keyPath: ["account", "subject", "key"],
        });
        store.createIndex("account", "account");
      }
      for (const name of ["marketSales", "markets", "openings"]) {
        if (!req.result.objectStoreNames.contains(name))
          req.result.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    database = undefined;
    throw err;
  }));
}
function gridCopies(raw: unknown): PricingCopy[] {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("items" in raw) ||
    !Array.isArray(raw.items)
  )
    return [];
  return raw.items.flatMap((item) => {
    const c = item?.card;
    if (
      !c ||
      !validCardId(c.subjectId) ||
      !(Number(item.quantity ?? item.available) > 0 || item.oneCopy === true)
    )
      return [];
    const variant =
      typeof item.veil === "boolean" || c.fullArt === true
        ? { veil: item.veil === true, fullArt: !!c.fullArt }
        : undefined;
    return [
      {
        subjectId: c.subjectId,
        name: typeof c.name === "string" ? c.name : "Card " + c.subjectId,
        rarity: typeof c.rarity === "string" ? c.rarity : undefined,
        variant,
        copyId: listingCopyId(item.copy),
        serial: Number.isSafeInteger(item.serial) ? item.serial : undefined,
        numberOne:
          typeof item.numberOne === "boolean"
            ? item.numberOne
            : typeof c.numberOne === "boolean"
              ? c.numberOne
              : Number.isSafeInteger(item.serial)
                ? item.serial === 1
                : undefined,
      },
    ];
  });
}
function putObservation(
  store: IDBObjectStore,
  row: CollectionRecord,
  changed: Set<string>,
) {
  const read = store.get([row.account, row.subject, row.key]);
  read.onsuccess = () => {
    const previous: CollectionRecord | undefined = read.result;
    if (row.native && previous?.native) {
      const newer = row.at > previous.at ? row : previous;
      const native = {
        ...newer.native!,
        copies: newer.native!.copies.map((c) => ({ ...c })),
      };
      const times: Record<string, number> = {};
      function retain(
        key: string,
        current: unknown,
        incoming: unknown,
        set: (value: unknown) => void,
      ) {
        const oldAt =
          current == null ? -1 : (previous!.nativeTimes?.[key] ?? previous!.at);
        if (incoming != null && row.at > oldAt) {
          set(incoming);
          times[key] = row.at;
        } else if (current != null) {
          set(current);
          times[key] = oldAt;
        }
      }
      for (const key of [
        "interested",
        "readership",
        "readershipSource",
        "families",
        "questMember",
      ] as const)
        retain(key, previous.native[key], row.native[key], (value) =>
          Object.assign(native, { [key]: value }),
        );
      const oldCopies = new Map(
        previous.native.copies.map((copy) => [copy.id, copy]),
      );
      const incomingCopies = new Map(
        row.native.copies.map((copy) => [copy.id, copy]),
      );
      for (const copy of native.copies) {
        const old = oldCopies.get(copy.id),
          incoming = incomingCopies.get(copy.id);
        for (const key of [
          "serial",
          "numberOne",
          "lockedInAlbum",
          "exclusive",
          "inTrade",
          "acquiredAt",
          "variant",
        ] as const) {
          const known = (c: typeof old) =>
            key === "variant" && c?.finishKnown === false
              ? undefined
              : c?.[key];
          retain(copy.id + ":" + key, known(old), known(incoming), (value) => {
            Object.assign(copy, { [key]: value });
            if (key === "variant") delete copy.finishKnown;
          });
        }
      }
      store.put({ ...newer, native, nativeTimes: times });
    } else if (row.target && previous?.target) {
      // Grid pages may omit fields, and responses can finish out of order.
      const merged = { ...previous.target };
      const times = { ...previous.fieldTimes };
      const sources = { ...previous.fieldSources };
      let updated = false;
      for (const [name, value] of Object.entries(row.target)) {
        const key = name as keyof PricingCopy;
        const oldAt =
          previous.target[key] === undefined ? -1 : times[key] ?? previous.at;
        if (
          value === undefined ||
          oldAt >= row.at ||
          (key === "name" &&
            value === "Card " + row.subject &&
            previous.target.name !== value)
        )
          continue;
        Object.assign(merged, { [key]: value });
        times[key] = row.at;
        sources[key] = row.source;
        updated = true;
      }
      if (!updated) return;
      // Preserve timestamps from records written before fieldTimes existed.
      for (const key of Object.keys(previous.target) as (keyof PricingCopy)[]) {
        if (previous.target[key] === undefined) continue;
        times[key] ??= previous.at;
        sources[key] ??= previous.source ?? "collection grid";
      }
      store.put({
        ...row,
        at: Math.max(previous.at, row.at),
        target: merged,
        fieldTimes: times,
        fieldSources: sources,
      });
    } else {
      if (previous && previous.at >= row.at) return;
      store.put(row);
    }
    changed.add(row.subject);
  };
}

async function observe(
  account: string,
  at: number,
  detail: boolean,
  raw: unknown,
) {
  const records: CollectionRecord[] = [];
  if (detail) {
    const native = parseInsights(raw);
    for (const copy of native.copies)
      if (copy.numberOne === undefined && copy.serial !== undefined)
        copy.numberOne = copy.serial === 1;
    records.push({
      account,
      at,
      subject: native.subjectId,
      key: "details",
      source: "collection detail",
      native,
    });
  } else
    for (const target of gridCopies(raw))
      records.push({
        account,
        at,
        subject: target.subjectId,
        source: "collection grid",
        key:
          target.copyId ??
          "group:" + (target.variant ? finishOf(target.variant) : "unknown"),
        target,
      });
  if (!records.length) return [];
  const changed = new Set<string>();
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("observed", "readwrite"),
      store = tx.objectStore("observed");
    for (const row of records) putObservation(store, row, changed);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  return [...changed];
}
// Keep just the latest individual sale in each finish and #1 group. Public market
// observations can then be used by the policy tester and by other game tabs.
async function rememberSales(
  subject: string,
  history: MarketHistory,
  at: number,
) {
  const sales = history.sales;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["marketSales", "markets"], "readwrite");
    const markets = tx.objectStore("markets");
    const key = [subject, history.finish];
    const previous = markets.get(key);
    previous.onsuccess = () => {
      if (!previous.result || previous.result.at < at)
        markets.put({ at, history }, key);
    };
    const store = tx.objectStore("marketSales");
    const read = store.get(subject);
    read.onsuccess = () => {
      const latest: MarketSale[] = read.result ?? [];
      for (const sale of sales) {
        const index = latest.findIndex(
          (s) => s.finish === sale.finish && !!s.numberOne === !!sale.numberOne,
        );
        if (index < 0) latest.push(sale);
        else if (Date.parse(latest[index].soldAt) < Date.parse(sale.soldAt))
          latest[index] = sale;
      }
      store.put(latest, subject);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
export async function cachedMarketSales(
  subject: string,
): Promise<MarketSale[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction("marketSales")
      .objectStore("marketSales")
      .get(subject);
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
}
async function stored<T>(
  name: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(name).objectStore(name).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export function observedMarket(subject: string, finish: string) {
  return stored<{ at: number; history: MarketHistory }>("markets", [
    subject,
    finish,
  ]);
}
export function observedRecord(account: string, subject: string, key: string) {
  return stored<CollectionRecord>("observed", [account, subject, key]);
}
export function observedOpening(account: string, id: string) {
  return stored<{ at: number; cards: OpeningCard[] }>("openings", [
    account,
    id.toLowerCase(),
  ]);
}
async function rememberOpening(account: string, raw: unknown, at: number) {
  const cards = parseOpening(raw);
  if (!cards.length) return [];
  const key = [account, cards[0].openingId.toLowerCase()];
  const db = await open();
  return new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(["openings", "observed"], "readwrite");
    const store = tx.objectStore("openings"),
      previous = store.get(key);
    const changed = new Set<string>();
    previous.onsuccess = () => {
      if (previous.result && previous.result.at >= at) return;
      for (const card of (previous.result?.cards ?? []) as OpeningCard[]) changed.add(card.subjectId);
      store.put({ at, cards }, key);
      for (const card of cards) {
        changed.add(card.subjectId);
        const key = card.instanceId.toLowerCase();
        putObservation(
          tx.objectStore("observed"),
          {
            account,
            subject: card.subjectId,
            source: "pack opening",
            key,
            at,
            target: {
              subjectId: card.subjectId,
              name: "Card " + card.subjectId,
              copyId: key,
              rarity: card.rarity,
              variant: card.finishKnown === false ? undefined : card.variant,
              serial: card.serial,
              numberOne:
                card.serial !== undefined ? card.serial === 1 : undefined,
            },
          },
          changed,
        );
      }
    };
    tx.oncomplete = () => resolve([...changed]);
    tx.onabort = () => reject(tx.error);
  });
}
const pendingChanges = new Map<string, Set<string>>();
let notifyTimer: ReturnType<typeof setTimeout> | undefined;
function notify(account: string, ids: string[]) {
  if (!ids.length) return;
  const pending = pendingChanges.get(account) ?? new Set<string>();
  ids.forEach((id) => pending.add(id));
  pendingChanges.set(account, pending);
  notifyTimer ??= setTimeout(() => {
    notifyTimer = undefined;
    const changes = [...pendingChanges];
    pendingChanges.clear();
    void chrome.tabs
      .query({ url: "https://kosmora.io/*" })
      .then((tabs) =>
        Promise.allSettled(
          tabs.flatMap((tab) =>
            tab.id === undefined
              ? []
              : changes.map(([owner, subjects]) =>
                  chrome.tabs.sendMessage(
                    tab.id!,
                    {
                      op: "policyObservationsChanged",
                      account: owner,
                      ids: [...subjects],
                    },
                    { frameId: 0 },
                  ),
                ),
          ),
        ),
      )
      .catch(() => {});
  }, 25);
}
export function installPricingCollection() {
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/")
    )
      return false;
    if (m?.op === "cachedMarketSales" && validCardId(m.id)) {
      void cachedMarketSales(m.id).then(reply, () => reply([]));
      return true;
    }
    if (
      m?.op === "marketSalesObserved" &&
      validCardId(m.id) &&
      validFinish(m.finish) &&
      Number.isSafeInteger(m.at) &&
      m.at <= Date.now()
    ) {
      void Promise.resolve()
        .then(() => rememberSales(m.id, parseHistory(m.raw, m.finish), m.at))
        .then(
          () => {
            notify("", [m.id]);
            reply(true);
          },
          () => reply(false),
        );
      return true;
    }
    if (
      (m?.op !== "pricingCollectionObserved" &&
        m?.op !== "pricingOpeningObserved") ||
      !/^[a-z0-9_]{1,24}$/.test(m.account) ||
      !Number.isSafeInteger(m.at) ||
      m.at > Date.now()
    )
      return false;
    const write =
      m.op === "pricingOpeningObserved"
        ? rememberOpening(m.account, m.raw, m.at)
        : observe(m.account, m.at, m.detail, m.raw);
    void write.then(
      (ids) => {
        notify(m.account, ids);
        reply(true);
      },
      () => reply(false),
    );
    return true;
  });
}
export interface TestCopy {
  target: PricingCopy;
  native?: CardInsights;
}
export async function cachedCopies(account: string): Promise<TestCopy[]> {
  const db = await open();
  const rows = await new Promise<CollectionRecord[]>((resolve, reject) => {
    const req = db
      .transaction("observed")
      .objectStore("observed")
      .index("account")
      .getAll(account);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const details = new Map(
    rows.filter((r) => r.native).map((r) => [r.subject, r]),
  );
  const copies = new Map<string, TestCopy>();
  for (const row of details.values())
    for (const copy of row.native!.copies) {
      const target = targetCopy(row.native!, copy);
      copies.set(row.subject + ":" + copy.id.toLowerCase(), {
        target,
        native: row.native,
      });
    }
  for (const row of rows) {
    if (!row.target) continue;
    const detail = details.get(row.subject),
      key = row.subject + ":" + row.key.toLowerCase();
    const existing = copies.get(key);
    if (existing && detail) {
      for (const [name, value] of Object.entries(row.target)) {
        const field = name as keyof PricingCopy;
        const detailAt =
          detail.nativeTimes?.[row.target.copyId + ":" + field] ?? detail.at;
        if (
          value !== undefined &&
          (existing.target[field] === undefined ||
            (row.fieldTimes?.[field] ?? row.at) > detailAt) &&
          !(field === "name" && value === "Card " + row.subject)
        )
          Object.assign(existing.target, { [field]: value });
      }
      continue;
    }
    if (detail && detail.at >= row.at) continue;
    if (
      !row.target.copyId &&
      detail?.native?.copies.some(
        (c) =>
          row.target?.variant &&
          finishOf(c.variant) === finishOf(row.target.variant),
      )
    )
      continue;
    copies.set(key, { target: row.target });
  }
  return [...copies.values()].sort((a, b) =>
    a.target.name.localeCompare(b.target.name),
  );
}
