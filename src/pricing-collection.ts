import { listingCopyId } from "./kosmora/my-listings";
import { parseInsights } from "./kosmora/contracts";
import { validCardId } from "./shared/services";
import { finishOf } from "./shared/sale-observations";
import { targetCopy, type PricingCopy } from "./shared/pricing-card";
import type { CardInsights } from "./shared/types";

interface CollectionRecord {
  account: string;
  subject: string;
  key: string;
  at: number;
  native?: CardInsights;
  target?: PricingCopy;
}
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("kosmore.pricing-collection", 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore("observed", {
        keyPath: ["account", "subject", "key"],
      });
      store.createIndex("account", "account");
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
              : undefined,
      },
    ];
  });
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
    records.push({
      account,
      at,
      subject: native.subjectId,
      key: "details",
      native,
    });
  } else
    for (const target of gridCopies(raw))
      records.push({
        account,
        at,
        subject: target.subjectId,
        key:
          target.copyId ??
          "group:" + (target.variant ? finishOf(target.variant) : "unknown"),
        target,
      });
  if (!records.length) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("observed", "readwrite"),
      store = tx.objectStore("observed");
    for (const row of records) {
      const read = store.get([row.account, row.subject, row.key]);
      read.onsuccess = () => {
        if (!read.result || read.result.at <= row.at) store.put(row);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
export function installPricingCollection() {
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (
      m?.op !== "pricingCollectionObserved" ||
      sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/") ||
      !/^[a-z0-9_]{1,24}$/.test(m.account) ||
      !Number.isSafeInteger(m.at)
    )
      return false;
    void observe(m.account, m.at, m.detail, m.raw).then(
      () => reply(true),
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
      copies.set(row.subject + ":" + copy.id, { target, native: row.native });
    }
  for (const row of rows) {
    if (!row.target) continue;
    const detail = details.get(row.subject),
      key = row.subject + ":" + row.key;
    if (detail && (detail.at >= row.at || copies.has(key))) continue;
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
