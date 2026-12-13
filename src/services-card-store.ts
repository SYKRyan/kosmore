import type { ServicesCard, ServicesListing } from "./shared/services";

export interface CachedCard {
  key: string;
  fetchedAt: number;
  freshUntil: number;
  card?: ServicesCard;
  missing?: boolean;
}

export interface CachedListings {
  key: string;
  fetchedAt: number;
  listings: (ServicesListing & { subjectId?: string })[];
  freshUntil?: number;
  startedAt?: number;
}

type Stores = { cards: CachedCard; listings: CachedListings };

interface StoredConnection {
  base: string;
  usesDefault?: boolean;
  session?: {
    token: string;
    blocked?: boolean;
    scopes?: string[];
    expiresAt: number;
    playerId: string;
    handle?: string;
  };
}

export class ServicesCardStore {
  private db?: Promise<IDBDatabase>;

  private open() {
    return (this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kosmore.services", 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("connection"))
          request.result.createObjectStore("connection");
        for (const name of ["cards", "listings"]) {
          if (request.result.objectStoreNames.contains(name)) continue;
          const store = request.result.createObjectStore(name, {
            keyPath: "key",
          });
          store.createIndex("fetchedAt", "fetchedAt");
        }
        request
          .transaction!.objectStore("cards")
          .createIndex("search", ["key", "card.name", "card.id", "card.rarity"]);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      this.db = undefined;
      throw error;
    }));
  }

  async get<K extends keyof Stores>(name: K, key: string) {
    const db = await this.open();
    return new Promise<Stores[K] | undefined>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async connection() {
    const db = await this.open();
    return new Promise<StoredConnection | undefined>((resolve, reject) => {
      const request = db.transaction("connection").objectStore("connection").get("current");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async getCards(keys: string[]) {
    const db = await this.open();
    const store = db.transaction("cards").objectStore("cards");
    return Promise.all(
      keys.map(
        (key) =>
          new Promise<CachedCard | undefined>((resolve, reject) => {
            const request = store.get(key);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          }),
      ),
    );
  }

  /** Read only index keys so searching old entries never loads their full market histories. */
  async searchCards(base: string, words: string[], limit: number, signal: AbortSignal) {
    const db = await this.open();
    const prefix = JSON.stringify([base]).slice(0, -1) + ",";
    return new Promise<Pick<ServicesCard, "id" | "name" | "rarity">[]>((resolve, reject) => {
      const matches: Pick<ServicesCard, "id" | "name" | "rarity">[] = [];
      const cursor = db
        .transaction("cards")
        .objectStore("cards")
        .index("search")
        .openKeyCursor(IDBKeyRange.bound([prefix], [prefix + "\uffff"]));
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row || signal.aborted || matches.length >= limit) {
          resolve(matches);
          return;
        }
        const [, name, id, rarity] = row.key as string[];
        const terms = (name + " " + id + " " + rarity).toLowerCase();
        if (words.every((w) => terms.includes(w))) matches.push({ id, name, rarity });
        row.continue();
      };
    });
  }

  async saveConnection(connection: StoredConnection, clearListings = true) {
    const db = await this.open();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["connection", "listings"], "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore("connection").put(connection, "current");
      if (clearListings) transaction.objectStore("listings").clear();
    });
  }

  async save(cards: CachedCard[], listings: CachedListings[], signal: AbortSignal) {
    const db = await this.open();
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["cards", "listings"], "readwrite");
      const abort = () => {
        try {
          transaction.abort();
        } catch {}
      };
      signal.addEventListener("abort", abort, { once: true });
      transaction.oncomplete = () => {
        signal.removeEventListener("abort", abort);
        resolve();
      };
      transaction.onabort = () => {
        signal.removeEventListener("abort", abort);
        reject(signal.reason ?? transaction.error);
      };
      for (const card of cards) transaction.objectStore("cards").put(card);
      const privateStore = transaction.objectStore("listings");
      for (const row of listings) {
        const old = privateStore.get(row.key);
        old.onsuccess = () => {
          if (
            (old.result?.startedAt ?? old.result?.fetchedAt ?? -1) <=
            (row.startedAt ?? row.fetchedAt)
          )
            privateStore.put(row);
        };
      }
    });
  }

  async prune(before: number) {
    const db = await this.open();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["cards", "listings"], "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      for (const name of ["cards", "listings"]) {
        const store = transaction.objectStore(name);
        const rows = store.index("fetchedAt").openCursor(IDBKeyRange.upperBound(before));
        rows.onsuccess = () => {
          const cursor = rows.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
      }
    });
  }
}
