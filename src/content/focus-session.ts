import { object, subjectId, text, uuid } from "../kosmora/contracts";
import type { GameClient } from "../kosmora/client";
import { allowed, validSet, type FocusOptions, type Gain } from "../shared/focus";
import { readSettings } from "../shared/settings";
export const pendingKey = (account: string) => "kosmore.focusSession." + account;
export type Pending = {
  token: string;
  previous: string[];
  target: string[];
  defaults: boolean;
  expected: string[];
  rarity?: string;
  phase: "writing" | "active" | "uncertain";
};
export async function pendingSession(account: string): Promise<Pending | undefined> {
  const key = pendingKey(account);
  const x = (await chrome.storage.local.get(key))[key] as Pending | undefined;
  if (
    x &&
    validSet(x.previous) &&
    validSet(x.target) &&
    validSet(x.expected) &&
    typeof x.token === "string" &&
    typeof x.defaults === "boolean" &&
    ["writing", "active", "uncertain"].includes(x.phase)
  )
    return x;
}
export const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
export function questProgress(raw: unknown) {
  const data = object(raw);
  if (
    !Array.isArray(data.quests) ||
    data.nextOffset != null ||
    (data.total != null && data.total !== data.quests.length)
  )
    throw Error("Quest progress is incomplete.");
  const missing = new Set<string>();
  let followed = 0;
  for (const row of data.quests) {
    const q = object(row);
    if (typeof q.state !== "string" && !Object.hasOwn(q, "followed"))
      throw Error("Unknown quest status.");
    if (q.state !== "following" && q.followed !== true) continue;
    followed++;
    if (!Array.isArray(q.stars)) throw Error("Missing quest stars.");
    for (const item of q.stars) {
      const star = object(item);
      if (typeof star.lit !== "boolean") throw Error("Unknown star status.");
      if (!star.lit) missing.add(subjectId(star.subjectId));
    }
  }
  return { followed, missing };
}
export function requestedCards(raw: unknown) {
  const data = object(raw);
  if (
    !Array.isArray(data.requests) ||
    data.nextOffset != null ||
    data.nextCursor != null ||
    (data.total != null && data.total !== data.requests.length)
  )
    throw Error("The native request list is incomplete. Refresh to try again.");
  const seen = new Set<string>();
  return data.requests.flatMap((item) => {
    const row = object(item),
      card = row.card ? object(row.card) : {},
      id = subjectId(row.subjectId);
    if (seen.has(id)) return [];
    seen.add(id);
    return [
      {
        id,
        name: typeof card.name === "string" ? card.name : id,
        status: text(row.status),
        image: typeof card.picture === "string" ? card.picture : undefined,
      },
    ];
  });
}
export function acquired(items: unknown): Gain[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    try {
      const r = object(item),
        face = r.card ? object(r.card) : {},
        art = Object.hasOwn(r, "fullArt") ? r.fullArt : face.fullArt;
      const gain: Gain = {
        subjectId: subjectId(r.subjectId ?? face.subjectId),
        copyId: uuid(r.instanceId).toLowerCase(),
      };
      if (art === true || (typeof art === "string" && art)) gain.finish = "fullart";
      else if (r.veil === true) gain.finish = "veil";
      else if (r.veil === false && (art === false || art === null)) gain.finish = "plain";
      if (typeof r.serial === "number" && Number.isSafeInteger(r.serial)) gain.serial = r.serial;
      return [gain];
    } catch {
      return [];
    }
  });
}
export class FocusSession {
  constructor(
    private client: GameClient,
    readonly account: string,
    private busy: () => boolean,
  ) {}
  private async verify(signal?: AbortSignal) {
    if ((await this.client.account(signal, true)).key !== this.account)
      throw Error("Player changed. Reopen Focus.");
  }
  async current(signal?: AbortSignal) {
    await this.verify(signal);
    const ids = object(await this.client.focusData("/preferences", signal)).focusFamilies;
    if (!validSet(ids)) throw Error("Cannot verify active focuses.");
    return ids;
  }
  private lock<T>(fn: () => Promise<T>) {
    return navigator.locks.request(
      pendingKey(this.account),
      { ifAvailable: true },
      async (lock) => {
        if (!lock || this.busy()) throw Error("Wait for the current operation to finish.");
        return fn();
      },
    );
  }
  async keep(token: string) {
    return this.lock(async () => {
      if ((await pendingSession(this.account))?.token === token)
        await chrome.storage.local.remove(pendingKey(this.account));
    });
  }
  async change(
    mode: "temporary" | "families" | "pack" | "packChase" | "manual" | "chase" | "settings",
    before: string[],
    after: string[],
    signal: AbortSignal,
    token?: string,
    valid: () => boolean = () => true,
    rarity?: string,
  ) {
    return this.lock(async () => {
      const key = pendingKey(this.account);
      let session = await pendingSession(this.account);
      const returning = mode === "manual" || mode === "chase";
      if (
        returning &&
        (!session ||
          session.token !== token ||
          (mode === "manual" && !sameSet(session.target, after)))
      )
        throw Error("Restore destination changed.");
      if (mode === "settings" && session)
        throw Error("Restore or keep your temporary focuses first.");
      // A selection on Families or Buy Packs supersedes only the recovery seen at click time.
      const permanent = mode === "families" || mode === "pack" || mode === "packChase";
      if (permanent && session?.token !== token)
        throw Error("Temporary focuses changed. Review your selection and try again.");
      const active = await this.current(signal);
      if (!sameSet(before, active))
        throw Error("Focuses changed. Review the current set: " + (active.join(", ") || "none"));
      if (!validSet(after)) throw Error("Choose up to three eligible families.");
      const settings = await readSettings(),
        f: FocusOptions = settings.focusAccounts?.[this.account] ?? {};
      if (
        mode !== "manual" &&
        (mode === "temporary"
          ? !settings.fusionSettingsEnabled || !f.enabled
          : !settings.packOpeningsEnabled ||
            ((mode === "chase" || mode === "packChase") && !allowed(f, "chase")))
      )
        throw Error("Focus changes disabled.");
      if (sameSet(active, after)) {
        if (!valid()) throw Error("Focus settings changed. Try again.");
        if (session && (returning || permanent)) await chrome.storage.local.remove(key);
        return active;
      }
      const destination = mode === "temporary" && !session && f.defaults?.length ? f.defaults : [];
      if ([...destination, ...after].some((id) => !active.includes(id))) {
        const choices = await this.client.families(signal);
        if (
          [...destination, ...after].some(
            (id) =>
              !active.includes(id) &&
              !choices.some((c) => c.id === id && c.name.toLowerCase() !== "piracy"),
          )
        )
          throw Error("An unknown family needs review.");
      }
      if (!valid()) throw Error("The recipe or result changed. Review again.");
      if (mode === "temporary" && !session)
        session = {
          previous: active,
          target: f.defaults?.length ? f.defaults : active,
          defaults: !!f.defaults?.length,
          expected: active,
          phase: "active",
          token: crypto.randomUUID(),
        };
      if (session) {
        session = {
          ...session,
          token: mode === "temporary" ? crypto.randomUUID() : session.token,
          phase: "writing",
          // Keep the Fusion selection if an attempted return cannot be confirmed.
          expected: mode === "temporary" ? after : session.expected,
          rarity: mode === "temporary" ? rarity : session.rarity,
        };
        await chrome.storage.local.set({ [key]: session });
      }
      try {
        await this.verify(signal);
        signal.throwIfAborted();
        if (this.busy() || !valid()) throw Error("Fusion context changed before verification.");
        await this.client.replaceFocuses(after, signal);
        const actual = await this.current();
        if (!sameSet(after, actual)) throw Error("Focus change incomplete.");
        if (session) {
          if (returning || permanent) await chrome.storage.local.remove(key);
          else await chrome.storage.local.set({ [key]: { ...session, phase: "active" } });
        }
        return actual;
      } catch {
        if (session)
          await chrome.storage.local.set({
            [key]: { ...session, phase: "uncertain" },
          });
        const actual = await this.current().catch(() => undefined);
        throw Error(
          "Change unconfirmed. Active focuses: " +
            (actual ? actual.join(", ") || "none" : "unknown") +
            ". Review before retrying.",
        );
      }
    });
  }
}
