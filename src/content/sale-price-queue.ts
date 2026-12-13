import type { BatchSalePrices, GameClient } from "../kosmora/client";
import { messageOf } from "../shared/types";
export class SalePriceQueue {
  constructor(
    private client: Pick<GameClient, "readBatchSalePrices">,
    private includeAuctions: () => boolean,
    private refreshCachedPrices: (ids: Set<string>) => void,
  ) {}
  private batchReads = new Map<string, Promise<BatchSalePrices | Error>>();
  private pendingSubjects = new Map<string, (result: BatchSalePrices | Error) => void>();
  private batchScope = new AbortController();

  get signal() {
    return this.batchScope.signal;
  }
  invalidate(id: string) {
    return !this.pendingSubjects.has(id) && this.batchReads.delete(id);
  }
  reset() {
    this.batchScope.abort();
    this.batchScope = new AbortController();

    this.batchReads.clear();
    for (const resolve of this.pendingSubjects.values()) resolve(new Error("Selection changed."));
    this.pendingSubjects.clear();
  }
  read(subject: string) {
    let read = this.batchReads.get(subject);
    if (!read) {
      if (!this.pendingSubjects.size) queueMicrotask(() => this.readPendingSubjects());
      read = new Promise((resolve) => this.pendingSubjects.set(subject, resolve));
      this.batchReads.set(subject, read);
    }
    return read;
  }
  private readPendingSubjects() {
    const pending = this.pendingSubjects;
    if (!pending.size) return;
    this.pendingSubjects = new Map();
    const subjects = [...pending.keys()];
    const reads = new Map(subjects.map((id) => [id, this.batchReads.get(id)]));
    const receive = (id: string, prices: BatchSalePrices | Error) => {
      const resolve = pending.get(id);
      if (resolve) {
        resolve(prices);
        pending.delete(id);
      } else if (this.batchReads.get(id) === reads.get(id) && !(prices instanceof Error)) {
        // Account-specific listing prices can settle after the public median.
        this.batchReads.set(id, Promise.resolve(prices));
        this.refreshCachedPrices(new Set([id]));
      }
    };
    void this.client
      .readBatchSalePrices(subjects, this.includeAuctions(), this.batchScope.signal, receive)
      .catch((error) => {
        for (const resolve of pending.values()) resolve(new Error(messageOf(error)));
      });
  }
}
