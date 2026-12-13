export const BATCH_SIZE = 100;

/** Public spare slots only. Candidates never start a batch on their own. */
export class NearbyCandidates {
  private documents = new Map<string, { ids: string[]; until: number }>();
  update(document: string, ids: string[]) {
    this.documents.delete(document);
    if (ids.length) this.documents.set(document, { ids, until: Date.now() + 60000 });
    if (this.documents.size > 32) this.documents.delete(this.documents.keys().next().value!);
  }
  clear() {
    this.documents.clear();
  }
  forDemand(demand: string[]) {
    const wanted = new Set(demand);
    const nearby = new Set<string>();
    for (const [key, { ids, until }] of [...this.documents].reverse()) {
      if (until < Date.now()) {
        this.documents.delete(key);
        continue;
      }
      const pivot = ids.findIndex((id) => wanted.has(id));
      if (pivot < 0) continue;
      // The document supplied scroll order. Start at the current viewport,
      // then backfill in reverse order if there is still spare capacity.
      for (const id of [...ids.slice(pivot + 1), ...ids.slice(0, pivot).reverse()])
        if (!wanted.has(id)) nearby.add(id);
      if (nearby.size >= 200) break;
    }
    return [...nearby].slice(0, 200);
  }
}

/** Aggregate counts only. The worker forgets IDs at disconnect or suspension. */
export class BatchUsage {
  private pending = new Set<string>();
  private seen = new Set<string>();
  private requests = 0;
  private sent = 0;
  private filled = 0;
  private used = 0;
  private truncated = false;
  record(ids: string[], extra: readonly string[]) {
    this.requests++;
    this.sent += ids.length;
    for (const id of ids)
      if (this.seen.size < 10000) this.seen.add(id);
      else this.truncated = true;
    for (const id of extra) {
      this.pending.add(id);
      this.filled++;
      if (this.pending.size > 2000) this.pending.delete(this.pending.values().next().value!);
    }
  }
  demand(ids: readonly string[]) {
    for (const id of ids) if (this.pending.delete(id)) this.used++;
  }
  snapshot() {
    return {
      requests: this.requests,
      cards: this.sent,
      distinct: this.seen.size,
      truncated: this.truncated,
      filled: this.filled,
      used: this.used,
    };
  }
}

export interface Job {
  interactive: boolean;
  promise: Promise<void>;
  resolve(): void;
  privateDemand: boolean;
  background: boolean;
  scoped: boolean;
  interests?: Set<AbortSignal>;
}

export interface QueueOptions {
  interactive?: boolean;
  background?: boolean;
  scoped?: boolean;
  interest?: AbortSignal;
}

export function wanted(job: Job) {
  return !job.interests || [...job.interests].some((signal) => !signal.aborted);
}

/** Called after removing cancelled interests. Private listing demand must never be used to fill a public batch. */
export function selectBatch(jobs: ReadonlyMap<string, Job>) {
  const queued = [...jobs];
  const demand = queued
    .filter(([, job]) => !job.background)
    .sort(([, a], [, b]) => Number(b.interactive) - Number(a.interactive));
  const includeMyListings = (demand[0] ?? queued[0])[1].privateDemand;
  const selected = demand
    .filter(([, job]) => job.privateDemand === includeMyListings)
    .slice(0, BATCH_SIZE);
  const restricted = selected.length ? selected.some(([, job]) => job.scoped) : queued[0][1].scoped;
  for (const entry of queued) {
    if (selected.length === BATCH_SIZE) break;
    if (
      entry[1].background &&
      entry[1].scoped === restricted &&
      entry[1].privateDemand === includeMyListings
    )
      selected.push(entry);
  }

  return { selected, includeMyListings, restricted };
}
