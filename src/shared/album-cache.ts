import type { Album } from "./types";

export const ALBUM_FRESH_MS = 300_000;
export const ALBUM_RETAIN_MS = ALBUM_FRESH_MS + 86_400_000;
export const albumMembershipKey = (account: string) => "kosmore.albumMembership." + account;
export const albumCatalogKey = (account: string) => "kosmore.albumCatalog." + account;
const names = (rows: Album[]) => rows.map(({ id, name, items }) => ({ id, name, items }));

interface Evidence {
  contains: boolean;
  confirmedAt: number;
  observedAt?: number;
}
type Membership = Record<string, Record<string, Evidence>>;
interface Catalog {
  albums?: Album[];
  until: number;
  error?: string;
}
interface Storage {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
}

export function membershipAge(confirmedAt?: number, now = Date.now()) {
  if (confirmedAt === undefined || now >= confirmedAt + ALBUM_RETAIN_MS) return "unknown";
  return now < confirmedAt + ALBUM_FRESH_MS ? "fresh" : "stale";
}

export class AlbumCache {
  private memory: Record<string, unknown> = {};
  constructor(private storage?: Storage) {}
  private async read<T>(key: string) {
    const data = this.storage ? await this.storage.get(key) : this.memory;
    return data[key] as T | undefined;
  }
  private async save(key: string, value: unknown) {
    if (this.storage) await this.storage.set({ [key]: value });
    else this.memory[key] = value;
  }
  private lock<T>(key: string, work: () => Promise<T>) {
    return globalThis.navigator?.locks ? navigator.locks.request(key, work) : work();
  }
  async catalog(account: string, load: () => Promise<Album[]>) {
    const key = albumCatalogKey(account);
    const cached = await this.read<Catalog>(key);
    if (cached && cached.until > Date.now() && cached.albums) return cached.albums;
    return this.lock(key, async () => {
      const hit = await this.read<Catalog>(key);
      if (hit && hit.until > Date.now()) {
        if (hit.albums) return hit.albums;
        throw new Error(hit.error);
      }
      let albums: Album[];
      const started = Date.now();
      try {
        albums = names(await load());
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        await this.save(key, {
          ...hit,
          until: Date.now() + ALBUM_FRESH_MS,
          error: String(error),
        });
        if (hit?.albums) return hit.albums;
        throw error;
      }
      await this.save(key, { albums, until: started + ALBUM_FRESH_MS });
      return albums;
    });
  }
  async observeCatalog(account: string, rows: Album[], observedAt: number) {
    const key = albumCatalogKey(account);
    await this.lock(key, async () => {
      const hit = await this.read<Catalog>(key);
      const until = observedAt + ALBUM_FRESH_MS;
      if (!hit?.albums || hit.until <= until) await this.save(key, { albums: names(rows), until });
    });
  }
  async invalidate(account: string, album: string, at: number) {
    const key = albumCatalogKey(account);
    await this.lock(key, async () => {
      const hit = await this.read<Catalog>(key);
      if (hit && hit.until <= at + ALBUM_FRESH_MS) await this.save(key, { ...hit, until: 0 });
    });
    const members = albumMembershipKey(account);
    await this.lock(members, async () => {
      const entries = (await this.read<Membership>(members)) ?? {};
      for (const row of Object.values(entries))
        if (row[album] && row[album].confirmedAt <= at) delete row[album];
      await this.save(members, entries);
    });
  }
  async forSubject(account: string, subject: string) {
    return (await this.read<Membership>(albumMembershipKey(account)))?.[subject] ?? {};
  }
  async confirm(
    account: string,
    subject: string,
    facts: Record<string, boolean>,
    confirmedAt: number,
    observedAt = confirmedAt,
  ) {
    await this.updateMembership(account, [[subject, facts]], confirmedAt, observedAt);
  }
  async confirmPage(account: string, album: string, subjects: string[], observedAt: number) {
    const present = { [album]: true };
    await this.updateMembership(
      account,
      subjects.map((subject) => [subject, present]),
      observedAt,
      observedAt,
    );
  }
  private async updateMembership(
    account: string,
    updates: [string, Record<string, boolean>][],
    confirmedAt: number,
    observedAt: number,
  ) {
    const key = albumMembershipKey(account);
    await this.lock(key, async () => {
      const entries = (await this.read<Membership>(key)) ?? {};
      for (const [id, albums] of Object.entries(entries)) {
        for (const [album, evidence] of Object.entries(albums))
          if (membershipAge(evidence.confirmedAt) === "unknown") delete albums[album];
        if (!Object.keys(albums).length) delete entries[id];
      }
      for (const [subject, facts] of updates) {
        const subjectAlbums = (entries[subject] ??= {});
        for (const [album, contains] of Object.entries(facts)) {
          const previous = subjectAlbums[album];
          if (
            !previous ||
            (previous.observedAt ?? previous.confirmedAt) < observedAt ||
            ((previous.observedAt ?? previous.confirmedAt) === observedAt &&
              previous.confirmedAt <= confirmedAt)
          )
            subjectAlbums[album] = { contains, confirmedAt, observedAt };
        }
      }
      await this.save(key, entries);
    });
  }
}
