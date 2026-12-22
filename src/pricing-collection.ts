import { transferReceipt } from "./shared/transfer-receipt";
import { validPersonalListing } from "./kosmora/my-listings";
import { mergeSample, type Sample } from "./shared/market-resolver";
import {
  copyStacks,
  stackCounts,
  mergeStacks,
  fusionStacks,
  type StackCounts,
} from "./shared/finish-ownership";
import type { GridCount, FinishCounts } from "./shared/collection-ownership";
import { listingCopyId } from "./kosmora/my-listings";
import { object, parseHistory, parseInsights, parseOpening } from "./kosmora/contracts";
import { validCardId } from "./shared/services";
import { finishOf } from "./shared/sale-observations";
import { targetCopy, type PricingCopy } from "./shared/pricing-card";
import type {
  CardInsights,
  MarketSale,
  MarketHistory,
  OpeningCard,
  OwnedCopy,
} from "./shared/types";
import { validFinish } from "./shared/sale-status";
import { openingCopy } from "./shared/observed-copies";
import { mergeOwnership, type OwnershipObservation } from "./shared/ownership-observation";
import type { PolicyTarget } from "./shared/policy-inputs";

type ObservationSource =
  | "collection detail"
  | "collection grid"
  | "collection badge"
  | "pack opening"
  | "album"
  | "fusion";
interface CollectionRecord {
  source?: ObservationSource;
  fieldSources?: Partial<Record<keyof PricingCopy, ObservationSource>>;
  nativeTimes?: Record<string, number>;
  account: string;
  subject: string;
  key: string;
  at: number;
  native?: CardInsights;
  ownership?: OwnershipObservation;
  stacks?: StackCounts;
  ownershipFinish?: string;
  latestGridAt?: number;
  removed?: boolean;
  slot?: number;
  target?: PricingCopy;
  fieldTimes?: Partial<Record<keyof PricingCopy, number>>;
}
import { openObservations as open } from "./observation-store";
function gridCopies(raw: unknown) {
  if (!raw || typeof raw !== "object" || !("items" in raw) || !Array.isArray(raw.items)) return [];
  return raw.items.flatMap((item) => {
    const c = item?.card;
    const subject = Number.isSafeInteger(c?.subjectId) ? String(c.subjectId) : c?.subjectId;
    if (
      !c ||
      !validCardId(subject) ||
      !(Number(item.quantity ?? item.available) > 0 || item.oneCopy === true)
    )
      return [];
    const variant =
      typeof item.veil === "boolean" || c.fullArt === true
        ? { veil: item.veil === true, fullArt: !!c.fullArt }
        : undefined;
    const target: PricingCopy = {
      subjectId: subject,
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
    };
    const quantity = Number.isSafeInteger(item.quantity) && item.quantity >= 1 ? item.quantity : 1;
    return [{ target, quantity }];
  });
}
// Read existing profiles lazily. A legacy subject total alone says nothing
// about which finish is duplicated. Recover only attributable quantities.
export function observedStacks(count?: CollectionRecord, details?: CollectionRecord) {
  if (count?.stacks) return count.stacks;
  const native = details?.native;
  const known =
    native && native.copiesKnown !== false ? copyStacks(native.copies, details!.at) : undefined;
  if (!count?.ownership || (details && details.at > count.at)) return known;
  const { finishes, minimum, exact, ids } = count.ownership;
  if (!finishes) {
    if (count.source === "fusion") return {};
    return known;
  }
  const complete =
    !!(exact || ids) && Object.values(finishes).reduce((sum, n) => sum + n, 0) === minimum;
  return mergeStacks(known, stackCounts(finishes, count.at, complete));
}
function putObservation(store: IDBObjectStore, row: CollectionRecord, changed: Set<string>) {
  const read = store.get([row.account, row.subject, row.key]);
  read.onsuccess = () => {
    const previous: CollectionRecord | undefined = read.result;
    if (row.ownership) {
      const oldStacks = observedStacks(previous);
      const stacks = mergeStacks(oldStacks, row.stacks ?? {});
      const keepMembership = () => {
        if (!previous) return;
        const latestGridAt = Math.max(previous.latestGridAt ?? -1, row.at);
        if (stacks !== oldStacks) changed.add(row.subject);
        if (stacks !== oldStacks || latestGridAt > (previous.latestGridAt ?? previous.at))
          store.put({ ...previous, stacks, latestGridAt });
      };
      // A row can update one finish even if the full set of copy IDs is
      // still unknown, or another finish was observed more recently.
      if ((previous?.latestGridAt ?? -1) > row.at) return keepMembership();
      const partial =
        (row.source === "collection grid" || row.source === "collection badge") &&
        !row.ownership.exact;
      // Positive evidence cannot erase a duplicate. Remember when it was
      // seen so a delayed, older response cannot erase it either.
      if (partial && previous?.ownership && row.ownership.minimum <= previous.ownership.minimum) {
        return keepMembership();
      }
      if ((previous?.ownership?.base?.at ?? previous?.at ?? -1) > row.at) return keepMembership();
      if (
        previous?.ownership?.ids &&
        row.ownership.exact &&
        !row.ownership.ids &&
        previous.ownership.minimum === row.ownership.minimum &&
        previous.at === row.at
      )
        return keepMembership();
      const ownership = mergeOwnership(
        previous?.ownership,
        previous?.at ?? -1,
        row.at,
        row.ownership,
      );
      store.put({
        ...(previous && previous.at > row.at ? previous : row),
        ownership,
        stacks,
      });
    } else if (row.native && previous?.native) {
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
        const oldAt = current == null ? -1 : (previous!.nativeTimes?.[key] ?? previous!.at);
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
      const oldCopies = new Map(previous.native.copies.map((copy) => [copy.id, copy]));
      const incomingCopies = new Map(row.native.copies.map((copy) => [copy.id, copy]));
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
            key === "variant" && c?.finishKnown === false ? undefined : c?.[key];
          retain(copy.id + ":" + key, known(old), known(incoming), (value) => {
            Object.assign(copy, { [key]: value });
            if (key === "variant") delete copy.finishKnown;
          });
        }
      }
      store.put({ ...newer, native, nativeTimes: times });
    } else if (row.target && previous?.target && !previous.removed) {
      // Grid pages may omit fields, and responses can finish out of order.
      const merged = { ...previous.target };
      const times = { ...previous.fieldTimes };
      const sources = { ...previous.fieldSources };
      let updated = false;
      for (const [name, value] of Object.entries(row.target)) {
        const key = name as keyof PricingCopy;
        const oldAt = previous.target[key] === undefined ? -1 : (times[key] ?? previous.at);
        if (
          value === undefined ||
          oldAt >= row.at ||
          (key === "name" && value === "Card " + row.subject && previous.target.name !== value)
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
  displayed = false,
  counts?: GridCount[],
) {
  const records: CollectionRecord[] = [];
  if (detail) {
    const native = parseInsights(raw);
    const finishes: FinishCounts = {};
    for (const copy of native.copies) {
      if (copy.finishKnown === false) continue;
      const finish = finishOf(copy.variant);
      finishes[finish] = (finishes[finish] ?? 0) + 1;
    }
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
    records.push({
      account,
      at,
      subject: native.subjectId,
      key: "ownership",
      stacks: copyStacks(native.copies, at),
      source: "collection detail",
      ownership: {
        minimum: native.copies.length,
        finishes,
        ids: native.copies.map((c) => c.id.toLowerCase()),
      },
    });
  } else {
    const bounds = new Map<
      string,
      { quantity: number; copies: Set<string>; finishes: Map<string, number> }
    >();
    for (const { target, quantity } of gridCopies(raw)) {
      if (!counts) {
        const bound = bounds.get(target.subjectId) ?? {
          quantity: 0,
          copies: new Set<string>(),
          finishes: new Map<string, number>(),
        };
        bound.quantity = Math.max(bound.quantity, quantity);
        if (target.variant) {
          const finish = finishOf(target.variant);
          bound.finishes.set(finish, Math.max(bound.finishes.get(finish) ?? 0, quantity));
        }
        if (target.copyId) bound.copies.add(target.copyId);
        bounds.set(target.subjectId, bound);
      }
      records.push({
        account,
        at,
        subject: target.subjectId,
        source: displayed ? "collection badge" : "collection grid",
        key: target.copyId ?? "group:" + (target.variant ? finishOf(target.variant) : "unknown"),
        target,
      });
    }
    if (counts) {
      for (const count of counts) {
        const { subject, at: observedAt, minimum, finishes, exact, ids } = count;
        if (
          !validCardId(subject) ||
          !Number.isSafeInteger(observedAt) ||
          observedAt > at ||
          !Number.isSafeInteger(minimum) ||
          minimum < 1
        )
          continue;
        records.push({
          account,
          at: observedAt,
          subject,
          key: "ownership",
          source: displayed ? "collection badge" : "collection grid",
          stacks: count.stacks,
          ownership: { minimum, exact, finishes, ids },
        });
      }
    } else
      for (const [subject, { quantity, copies, finishes }] of bounds) {
        records.push({
          account,
          at,
          subject,
          key: "ownership",
          stacks: stackCounts(Object.fromEntries(finishes), at, false),
          ownershipFinish: finishes.size === 1 ? [...finishes.keys()][0] : undefined,
          source: displayed ? "collection badge" : "collection grid",
          ownership: {
            finishes: Object.fromEntries(finishes),
            minimum: Math.max(
              quantity,
              copies.size,
              [...finishes.values()].reduce((a, b) => a + b, 0),
            ),
          },
        });
      }
  }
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
async function rememberSales(subject: string, history: MarketHistory, at: number) {
  const sales = history.sales;
  let changed = false;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["marketSales", "markets"], "readwrite");
    const markets = tx.objectStore("markets");
    const key = [subject, history.finish];
    const previous = markets.get(key);
    previous.onsuccess = () => {
      const merged = mergeSample({ at, history }, previous.result);
      changed =
        changed || JSON.stringify(previous.result?.history) !== JSON.stringify(merged.history);
      if (changed || merged.at !== previous.result?.at) markets.put(merged, key);
    };
    const store = tx.objectStore("marketSales");
    const read = store.get(subject);
    read.onsuccess = () => {
      const latest: MarketSale[] = read.result ?? [];
      let updated = false;
      for (const sale of sales) {
        const index = latest.findIndex(
          (s) => s.finish === sale.finish && !!s.numberOne === !!sale.numberOne,
        );
        if (index < 0) {
          latest.push(sale);
          updated = true;
        } else if (Date.parse(latest[index].soldAt) < Date.parse(sale.soldAt)) {
          latest[index] = sale;
          updated = true;
        }
      }
      if (updated) {
        store.put(latest, subject);
        changed = true;
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  return changed;
}
export async function cachedMarketSales(subject: string): Promise<MarketSale[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction("marketSales").objectStore("marketSales").get(subject);
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
}
async function stored<T>(name: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(name).objectStore(name).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function marketSamples(subjects: string[]) {
  const db = await open();
  const store = db.transaction("markets").objectStore("markets");
  return Promise.all(
    subjects.map(
      (subject) =>
        new Promise<Sample[]>((resolve, reject) => {
          const query = store.getAll(IDBKeyRange.bound([subject], [subject, []]), 3);
          query.onsuccess = () => resolve(query.result);
          query.onerror = () => reject(query.error);
        }),
    ),
  );
}
export function observedMarket(subject: string, finish: string) {
  return stored<{ at: number; history: MarketHistory }>("markets", [subject, finish]);
}
export function observedRecord(account: string, subject: string, key: string) {
  return stored<CollectionRecord>("observed", [account, subject, key]);
}
export function observedOpening(account: string, id: string) {
  return stored<{ at: number; cards: OpeningCard[] }>("openings", [account, id.toLowerCase()]);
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
      if (
        previous.result?.cards?.length &&
        (previous.result.completed || previous.result.cards.length >= cards.length)
      )
        return;

      store.put({ at, cards, completed: object(raw).state === "presentation_complete" }, key);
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
              numberOne: card.serial !== undefined ? card.serial === 1 : undefined,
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
interface AlbumPage {
  at: number;
  next: string | null;
  items: { target: PricingCopy; slot: number }[];
}
type AlbumPages = Record<string, AlbumPage>;

function responseCopy(raw: unknown, album: boolean): PricingCopy | undefined {
  if (!raw || typeof raw !== "object") return;
  const row = object(raw);
  const card = row.card && typeof row.card === "object" ? object(row.card) : row;
  const id = String(row.subjectId ?? card.subjectId ?? "");
  if (!validCardId(id)) return;
  const veil = row.veil ?? card.veil;
  return {
    subjectId: id,
    name: typeof card.name === "string" ? card.name : "Card " + id,
    rarity: typeof card.rarity === "string" ? card.rarity : undefined,
    copyId: listingCopyId(row.instanceId ?? row.copyId ?? row.copy),
    // The album editor omits veil on a plain placement.
    variant:
      album || typeof veil === "boolean" || card.fullArt === true
        ? { veil: veil === true, fullArt: card.fullArt === true }
        : undefined,
    serial:
      typeof row.serial === "number" && Number.isSafeInteger(row.serial) ? row.serial : undefined,
  };
}
export function observedAlbum(account: string, album: string) {
  return stored<AlbumPages>("albums", [account, album]);
}
export function albumCopy(pages: AlbumPages | undefined, target: PricingCopy) {
  let cursor: string | null = "",
    at = 0;
  const seen = new Set<string>(),
    matches: PricingCopy[] = [];
  while (cursor !== null && !seen.has(cursor)) {
    const page: AlbumPage | undefined = pages?.["p:" + cursor];
    if (!page || page.at < at) break;
    seen.add(cursor);
    at = page.at;
    for (const { target: item } of page.items) {
      if (
        item.subjectId === target.subjectId &&
        item.variant &&
        target.variant &&
        finishOf(item.variant) === finishOf(target.variant)
      )
        matches.push(item);
    }
    cursor = page.next;
  }
  return matches.length === 1 ? matches[0] : undefined;
}
async function rememberAlbum(account: string, album: string, at: number, raw: unknown) {
  const r = object(raw);
  if (
    (r.owner !== undefined && String(r.owner).toLowerCase() !== account) ||
    !Array.isArray(r.items) ||
    typeof r.cursor !== "string" ||
    (r.next !== null && typeof r.next !== "string")
  )
    return [];
  const cursor = r.cursor;
  const page: AlbumPage = {
    at,
    next: r.next,
    items: r.items.flatMap((row, slot) => {
      const target = responseCopy(row, true);
      return target ? [{ target, slot }] : [];
    }),
  };
  const db = await open(),
    changed = new Set<string>();
  return new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(["albums", "observed"], "readwrite");
    const store = tx.objectStore("albums"),
      key = [account, album],
      read = store.get(key);
    read.onsuccess = () => {
      const pages: AlbumPages = read.result ?? {};
      if ((pages["p:" + cursor]?.at ?? -1) >= at || (pages["p:"]?.at ?? -1) > at) return;
      for (const [k, old] of Object.entries(pages)) {
        if (k === "p:" + cursor || (!cursor && old.at <= at)) {
          old.items.forEach(({ target }) => changed.add(target.subjectId));
          delete pages[k];
        }
      }
      pages["p:" + cursor] = page;
      store.put(pages, key);
      for (const { target } of page.items) {
        changed.add(target.subjectId);
        if (target.copyId)
          putObservation(
            tx.objectStore("observed"),
            {
              account,
              subject: target.subjectId,
              key: target.copyId,
              at,
              source: "album",
              target,
            },
            changed,
          );
      }
    };
    tx.oncomplete = () => resolve([...changed]);
    tx.onabort = () => reject(tx.error);
  });
}
async function rememberMutation(account: string, at: number, raw: unknown, eventId?: string) {
  const r = object(raw);
  if (!Array.isArray(r.cards) || !Array.isArray(r.consumed)) return [];
  const changes = new Map<string, { gained: PricingCopy[]; lost: PricingCopy[] }>();
  const unresolved = new Set<string>();
  let unknownInputs = r.inputsComplete !== true;
  for (const [rows, gain] of [
    [r.cards, true],
    [r.consumed, false],
  ] as const) {
    for (const row of rows) {
      const target = responseCopy(row, false);
      if (!target) {
        const id =
          !gain &&
          listingCopyId(
            typeof row === "string" ? row : (row?.instanceId ?? row?.copyId ?? row?.copy),
          );
        if (id) unresolved.add(id);
        else if (!gain) unknownInputs = true;
        continue;
      }
      const change = changes.get(target.subjectId) ?? { gained: [], lost: [] };
      (gain ? change.gained : change.lost).push(target);
      changes.set(target.subjectId, change);
    }
  }
  if (unresolved.size) {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("observed"),
        store = tx.objectStore("observed");
      function found(record: CollectionRecord, id: string) {
        if (!unresolved.delete(id)) return;
        const change = changes.get(record.subject) ?? {
          gained: [],
          lost: [],
        };
        change.lost.push({
          subjectId: record.subject,
          copyId: id,
          name: "Card " + record.subject,
          variant: record.target?.variant,
        });
        changes.set(record.subject, change);
      }
      // New copy rows have an indexed account/copy key. Only legacy snapshots
      // that embedded the ID inside details require the fallback scan.
      let remaining = unresolved.size;
      for (const id of unresolved) {
        const lookup = store.index("byCopy").get([account, id]);
        lookup.onsuccess = () => {
          if (lookup.result) found(lookup.result, id);
          if (--remaining || !unresolved.size) return;
          const cursor = store.index("byCopy").openCursor([account, "details"]);
          cursor.onsuccess = () => {
            if (!cursor.result) return;
            const record: CollectionRecord = cursor.result.value;
            for (const copy of record.native?.copies ?? []) found(record, copy.id.toLowerCase());
            if (unresolved.size) cursor.result.continue();
          };
        };
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  }
  if (!changes.size) return [];
  const db = await open(),
    changed = new Set<string>();
  const all = [...changes.values()];
  // An output instance is minted once, and an input instance is consumed once.
  const receiptFor = (copies: PricingCopy[]) =>
    copies.flatMap((c) => (c.copyId ? [c.copyId] : [])).sort()[0];
  const outputReceipt = receiptFor(all.flatMap((change) => change.gained));
  const receipt = eventId ?? outputReceipt ?? receiptFor(all.flatMap((change) => change.lost));
  return new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(["observed", "fusionReceipts"], "readwrite");
    const store = tx.objectStore("observed");
    function apply() {
      for (const [subject, { gained, lost }] of changes) {
        const key = [account, subject, "ownership"];
        const read = store.get(key),
          detail = store.get([account, subject, "details"]);
        detail.onsuccess = () => {
          const previous: CollectionRecord | undefined = read.result,
            legacy: CollectionRecord | undefined = detail.result;
          if (!previous && !legacy && !gained.length && !lost.some((copy) => copy.copyId)) return;
          const oldAt = previous?.at ?? legacy?.at ?? -1;
          const legacyIds =
            legacy?.native?.copiesKnown !== false
              ? legacy?.native?.copies.map((c) => c.id.toLowerCase())
              : undefined;
          const baseline =
            previous?.ownership ?? (legacyIds && { ids: legacyIds, minimum: legacyIds.length });
          const incomplete =
            unknownInputs ||
            unresolved.size > 0 ||
            [...gained, ...lost].some((copy) => !copy.copyId);
          const gains: string[] = [],
            losses: string[] = [];
          for (const copy of lost) {
            if (!copy.copyId) continue;
            losses.push(copy.copyId);
            putObservation(
              store,
              {
                account,
                subject,
                key: copy.copyId,
                at,
                source: "fusion",
                removed: true,
              },
              changed,
            );
          }
          for (const target of gained) {
            if (!target.copyId) continue;
            gains.push(target.copyId);
            putObservation(
              store,
              {
                account,
                subject,
                key: target.copyId,
                at,
                source: "fusion",
                target,
              },
              changed,
            );
          }
          if (at < (previous?.ownership?.base?.at ?? oldAt)) return;
          const ownership = mergeOwnership(
            baseline,
            oldAt,
            at,
            incomplete ? { minimum: gained.length ? 1 : 0 } : undefined,
            gains,
            losses,
          );
          store.put({
            account,
            subject,
            key: "ownership",
            at: Math.max(oldAt, at),
            source: "fusion",
            stacks: fusionStacks(
              observedStacks(previous, legacy),
              at,
              incomplete,
              gained
                .filter((c) => !c.copyId || !baseline?.ids?.includes(c.copyId))
                .map((c) => c.variant),
              lost
                .filter((c) => !c.copyId || !baseline?.ids || baseline.ids.includes(c.copyId))
                .map((c) => {
                  const copy = legacy?.native?.copies.find(
                    (item) => item.id.toLowerCase() === c.copyId,
                  );
                  return c.variant ?? (copy?.finishKnown !== false ? copy?.variant : undefined);
                }),
            ),
            ownership,
          } satisfies CollectionRecord);
          changed.add(subject);
        };
      }
    }
    if (receipt) {
      const receipts = tx.objectStore("fusionReceipts"),
        key = [account, receipt, outputReceipt ? "gained" : "lost"];
      const lookup = receipts.get(key);
      lookup.onsuccess = () => {
        if (lookup.result !== undefined) return;
        receipts.put(at, key);
        apply();
      };
    } else apply();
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
    for (const [account, ids] of changes)
      void chrome.runtime
        .sendMessage({ op: "policyObservationsChanged", account, ids: [...ids] })
        .catch(() => {});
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
// Keep historical metadata in storage, but never choose an arbitrary survivor
// when the grid proves there are fewer copies in a finish than the old IDs.
export function currentCollectionDetails(
  details: CollectionRecord | undefined,
  count: CollectionRecord | undefined,
): CardInsights | undefined {
  const native = details?.native;
  const membership = count?.ownership;
  if (!details || !native || !count || count.at <= details.at || !membership?.exact) return native;
  const ids = membership.ids && new Set(membership.ids);
  const old: FinishCounts = {};
  for (const copy of native.copies) {
    if (copy.finishKnown === false) continue;
    const finish = finishOf(copy.variant);
    old[finish] = (old[finish] ?? 0) + 1;
  }
  const copies = native.copies.filter((copy) => {
    if (ids) return ids.has(copy.id.toLowerCase());
    if (copy.finishKnown === false) return native.copies.length <= membership.minimum;
    const finish = finishOf(copy.variant);
    return (old[finish] ?? 0) <= (membership.finishes?.[finish] ?? 0);
  });
  if (copies.length === native.copies.length && copies.length === membership.minimum) return native;
  return { ...native, copies, copiesKnown: false };
}
// A replay can supply metadata long after a sale. Only membership observations
// or a confirmed copy change can establish that a historical copy is still ours.
export function ownsObservedCopy(
  copyId: string,
  details?: CollectionRecord,
  count?: CollectionRecord,
  grid?: CollectionRecord,
) {
  const id = copyId.toLowerCase();
  const membership = count?.ownership;
  const change = membership?.changes?.[id];
  const detailAt = details?.at ?? -1;
  const baseAt = membership?.base?.at ?? count?.at ?? -1;
  const gridSource = grid?.fieldSources?.copyId ?? grid?.source;
  const gridAt = grid?.fieldTimes?.copyId ?? grid?.at ?? -1;
  if (grid && gridAt >= Math.max(baseAt, detailAt, change?.at ?? -1)) {
    if (grid.removed) return false;
    if (gridSource === "collection grid" || gridSource === "collection badge")
      return grid.target?.copyId?.toLowerCase() === id;
  }
  if (change && change.at >= detailAt) return change.owned;
  if (membership?.ids && baseAt >= detailAt) return membership.ids.includes(id);
  if (count?.source === "fusion" && baseAt > detailAt && !membership?.base?.ids) return false;
  return (
    currentCollectionDetails(details, count)?.copies.some((c) => c.id.toLowerCase() === id) ?? false
  );
}

async function tooltipObservation(account: string, target: PolicyTarget & { reveal?: boolean }) {
  const [details, ownership, album, openings] = await Promise.all([
    observedRecord(account, target.subjectId, "details"),
    observedRecord(account, target.subjectId, "ownership"),
    target.albumId ? observedAlbum(account, target.albumId) : undefined,
    Promise.all((target.openingIds ?? []).map((id) => observedOpening(account, id))),
  ]);
  const opened = openingCopy(target, openings);
  const id = target.copyId ?? albumCopy(album, target)?.copyId ?? opened?.card.instanceId;
  const membership = ownership?.ownership;
  const detailAt = details?.at ?? -1;
  const currentIds =
    membership?.ids && ownership!.at >= detailAt ? new Set(membership.ids) : undefined;
  const copies = new Map<string, OwnedCopy>();
  const current = currentCollectionDetails(details, ownership);
  for (const copy of current?.copies ?? []) {
    const key = copy.id.toLowerCase();
    if (!currentIds || currentIds.has(key)) copies.set(key, copy);
  }
  // A Fusion delta can establish an exact set even before another detail response arrives.
  const needed = new Set(currentIds ? [...currentIds].filter((key) => !copies.has(key)) : []);
  for (const [key, change] of Object.entries(membership?.changes ?? {})) {
    if (change.at < detailAt) continue;
    if (change.owned) needed.add(key);
    else copies.delete(key);
  }
  if (id) needed.add(id.toLowerCase());
  let at = Math.max(detailAt, ownership?.at ?? -1);
  await Promise.all(
    [...needed].map(async (key) => {
      const row = await observedRecord(account, target.subjectId, key);
      if (!row || row.at < detailAt) return;
      at = Math.max(at, row.at);
      if (row.removed) {
        copies.delete(key);
        return;
      }
      if (currentIds && !currentIds.has(key) && ownership!.at >= row.at) return;
      if (membership?.exact && row.at < ownership!.at && !copies.has(key)) return;
      const known = copies.get(key),
        item = row.target;
      const variant =
        item?.variant ??
        known?.variant ??
        (target.copyId?.toLowerCase() === key ? target.variant : undefined);
      if (!item || !variant) return;
      copies.set(key, {
        ...known,
        id: key,
        subjectId: target.subjectId,
        state: known?.state ?? "unknown",
        variant,
        serial: item.serial ?? known?.serial,
      });
    }),
  );
  const complete = currentIds
    ? [...currentIds].every((key) => copies.has(key)) && copies.size === currentIds.size
    : !!details?.native &&
      details.native.copiesKnown !== false &&
      (!ownership || ownership.at <= detailAt);
  return {
    copies: [...copies.values()],
    at,
    complete,
    superseded: current !== details?.native,
    id,
    openingKnown: openings.length > 0 && openings.every(Boolean),
  };
}
async function applyReceipt(account: string, at: number, source: string, raw: unknown) {
  if (source === "fusion") return rememberMutation(account, at, raw);
  if (
    source === "sale" &&
    validPersonalListing(raw) &&
    raw.copyId &&
    raw.state === "sold" &&
    raw.group === "sold" &&
    Date.parse(raw.endsAt) <= at
  ) {
    return rememberMutation(
      account,
      Date.parse(raw.endsAt),
      {
        cards: [],
        consumed: [
          {
            subjectId: raw.subjectId,
            copyId: raw.copyId,
            veil: raw.finish === "veil",
            fullArt: raw.finish === "fullart",
          },
        ],
        inputsComplete: true,
      },
      "sale:" + raw.id,
    );
  }
  const transfer = source === "transfer" ? transferReceipt(raw) : undefined;
  if (transfer && transfer.handle === account)
    return rememberMutation(
      account,
      at,
      { cards: transfer.received, consumed: transfer.sent, inputsComplete: true },
      "transfer:" + transfer.id,
    );
  return [];
}
async function recordOpening(account: string, raw: unknown, at: number, acquired: boolean) {
  const cards = parseOpening(raw);
  if (
    !cards.length ||
    new Set(cards.map((c) => c.slot)).size !== cards.length ||
    new Set(cards.map((c) => c.instanceId.toLowerCase())).size !== cards.length
  )
    return [];
  const ids = await rememberOpening(account, raw, at);
  if (!acquired || object(raw).state !== "presentation_complete") return ids;
  const changes = await rememberMutation(
    account,
    at,
    { cards: object(raw).cards, consumed: [], inputsComplete: true },
    "opening:" + cards[0].openingId.toLowerCase(),
  );
  return [...new Set([...changes, ...ids])];
}
export function installPricingCollection() {
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/")
    )
      return false;
    if (
      m?.op === "tooltipObservation" &&
      /^[a-z0-9_]{1,24}$/.test(m.account) &&
      validCardId(m.target?.subjectId)
    ) {
      void tooltipObservation(m.account, m.target).then(reply, () => reply(null));
      return true;
    }
    if (m?.op === "cachedOpening" && /^[a-z0-9_]{1,24}$/.test(m.account) && listingCopyId(m.id)) {
      void observedOpening(m.account, m.id).then(reply, () => reply(null));
      return true;
    }
    if (m?.op === "marketSamples" && validCardId(m.id)) {
      void marketSamples([m.id]).then(
        ([samples]) => reply(samples),
        () => reply([]),
      );
      return true;
    }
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
          (changed) => {
            if (changed) notify("", [m.id]);
            reply(true);
          },
          () => reply(false),
        );
      return true;
    }
    if (
      (m?.op !== "cardResponseObserved" &&
        m?.op !== "pricingCollectionObserved" &&
        m?.op !== "pricingOpeningObserved") ||
      !/^[a-z0-9_]{1,24}$/.test(m.account) ||
      !Number.isSafeInteger(m.at) ||
      m.at > Date.now()
    )
      return false;
    const write =
      m.op === "cardResponseObserved"
        ? m.source === "album" && listingCopyId(m.album)
          ? rememberAlbum(m.account, m.album.toLowerCase(), m.at, m.raw)
          : applyReceipt(m.account, m.at, m.source, m.raw)
        : m.op === "pricingOpeningObserved"
          ? recordOpening(m.account, m.raw, m.at, m.acquired === true)
          : observe(m.account, m.at, m.detail, m.raw, m.displayed === true, m.counts);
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
    const req = db.transaction("observed").objectStore("observed").index("account").getAll(account);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const counts = new Map(rows.filter((r) => r.ownership).map((r) => [r.subject, r]));
  const details = new Map(
    rows
      .filter((r) => r.native)
      .map((r) => [
        r.subject,
        { ...r, native: currentCollectionDetails(r, counts.get(r.subject)) },
      ]),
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
    if (row.removed && row.at >= (details.get(row.subject)?.at ?? 0)) {
      copies.delete(row.subject + ":" + row.key);
      continue;
    }
    if (!row.target) continue;
    const detail = details.get(row.subject),
      key = row.subject + ":" + row.key.toLowerCase();
    const existing = copies.get(key);
    if (existing && detail) {
      for (const [name, value] of Object.entries(row.target)) {
        const field = name as keyof PricingCopy;
        const detailAt = detail.nativeTimes?.[row.target.copyId + ":" + field] ?? detail.at;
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
    const count = counts.get(row.subject);
    if (
      count?.ownership?.exact &&
      row.at < count.at &&
      row.target.copyId &&
      !count.ownership.ids?.includes(row.key)
    )
      continue;
    if (
      !row.target.copyId &&
      detail?.native?.copies.some(
        (c) => row.target?.variant && finishOf(c.variant) === finishOf(row.target.variant),
      )
    )
      continue;
    copies.set(key, { target: row.target });
  }
  return [...copies.values()].sort((a, b) => a.target.name.localeCompare(b.target.name));
}
