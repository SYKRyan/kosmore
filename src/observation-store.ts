const NAME = "kosmore.pricing-collection";
const DAY = 86_400_000;
let database: Promise<IDBDatabase> | undefined;

/** Upgrade in place. Keep legacy private observations and the original compound keys. */
export function openObservations() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, 5);
    req.onupgradeneeded = () => {
      const db = req.result;
      const observed = db.objectStoreNames.contains("observed")
        ? req.transaction!.objectStore("observed")
        : db.createObjectStore("observed", { keyPath: ["account", "subject", "key"] });
      if (!observed.indexNames.contains("account")) observed.createIndex("account", "account");
      if (!observed.indexNames.contains("byCopy"))
        observed.createIndex("byCopy", ["account", "key"]);
      for (const name of ["marketSales", "markets", "openings", "albums", "fusionReceipts"]) {
        const store = db.objectStoreNames.contains(name)
          ? req.transaction!.objectStore(name)
          : db.createObjectStore(name);
        if ((name === "markets" || name === "openings") && !store.indexNames.contains("at"))
          store.createIndex("at", "at");
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      db.onclose = () => {
        database = undefined;
      };
      resolve(db);
      void pruneObservations(db).catch(() => {
        /* A later worker start can retry. */
      });
    };
    req.onerror = () => reject(req.error);
  }).catch((error) => {
    database = undefined;
    throw error;
  }));
}

// Maintenance runs after opening, once per day. Never delete user-authored
// settings, confirmed prices, ownership baselines or the latest sale by finish.
async function pruneObservations(db: IDBDatabase) {
  const key = "kosmore.observations.pruned",
    now = Date.now();
  if (Number((await chrome.storage.local.get(key))[key] ?? 0) > now - DAY) return;
  const cutoff = now - 90 * DAY;
  for (const name of ["markets", "openings", "albums", "fusionReceipts"]) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(name, "readwrite");
      const store = tx.objectStore(name);
      const indexed = store.indexNames.contains("at");
      const cursor = indexed
        ? store.index("at").openCursor(IDBKeyRange.upperBound(cutoff, true))
        : store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (
          indexed ||
          (name === "fusionReceipts"
            ? row.value < cutoff
            : Object.values(row.value as Record<string, { at: number }>).every(
                (page) => page.at < cutoff,
              ))
        )
          row.delete();
        row.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  }
  await chrome.storage.local.set({ [key]: now });
}
