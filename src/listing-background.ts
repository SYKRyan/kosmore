import type { ListingHistorySync } from "./listing-history-sync";
import { isRequest } from "./shared/messages";
import { ListingCacheService } from "./shared/listing-cache";
import { messageOf } from "./shared/types";
import { validRecordedListing, type ListingReceipt } from "./kosmora/listing-capture";

export function installListingBackground(history: ListingHistorySync) {
  const service = new ListingCacheService(chrome.storage.local, chrome.storage.session);
  // A relist confirmation can be followed immediately by the native auction
  // response. Persist the receipt before resolving observations received later.
  let pendingWrites = Promise.resolve();
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.tab?.id === undefined ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/") ||
      !isRequest(message) ||
      !(
        message.op === "listingCache" ||
        message.op === "listingSavedPrice" ||
        message.op === "listingAccountVerified" ||
        message.op === "listingRecord" ||
        message.op === "listingCopiesObserved" ||
        message.op === "listingObserved"
      )
    )
      return false;
    void (async () => {
      const { accountKey, subjectId } = message;
      if (message.op === "listingCopiesObserved") {
        await service.updateSaleStatus(accountKey, [], [], {
          subjectId,
          ...message.copies,
        });
        return null;
      }
      if (message.op === "listingAccountVerified") return history.importVerified(accountKey);
      if (message.op === "listingSavedPrice")
        return history.latest(accountKey, subjectId, message.market);
      if (message.op === "listingCache") return service.tracked(accountKey, subjectId);
      const subjects = new Set<string>();
      const update = pendingWrites.then(async () => {
        if (message.op === "listingRecord") {
          const changes = message.changes ?? [];
          const identities = await history.knownSubjects(accountKey, changes).catch(() => []);
          const auctions = changes.length
            ? await service.updateSaleStatus(accountKey, changes, identities)
            : undefined;
          const records = message.records.map((record) => {
            const known = auctions?.[record.id];
            if (
              !known ||
              known.subjectId !== record.subjectId ||
              (known.copyId && record.copyId && known.copyId !== record.copyId) ||
              (known.finish && record.finish && known.finish !== record.finish)
            )
              return record;
            const finish = record.finish ?? known.finish;
            return {
              ...record,
              finish,
              numberOne: finish === "fullart" ? undefined : (record.numberOne ?? known.numberOne),
            };
          });
          const receipts: ListingReceipt[] = [];
          for (const { auctionId, submittedAt, copyId, startPrice } of message.receipts ?? []) {
            const row = {
              id: auctionId,
              subjectId: auctions?.[auctionId]?.subjectId,
              finish: auctions?.[auctionId]?.finish,
              numberOne: auctions?.[auctionId]?.numberOne,
              submittedAt,
              copyId: copyId ?? auctions?.[auctionId]?.copyId,
              startPrice,
            };
            if (validRecordedListing(row)) records.push(row);
            else receipts.push({ auctionId, submittedAt });
          }
          if (!records.length && !receipts.length) return null;
          for (const record of records) subjects.add(record.subjectId);
          await history.record(accountKey, records, receipts);
          await service.record(accountKey, records);
        } else if (message.op === "listingObserved") {
          await service.updateSaleStatus(accountKey, [], message.rows);
          if (message.saveHistory === false) return null;
          const resolved = await history.observe(accountKey, message.rows);
          if (resolved.length) await service.record(accountKey, resolved);
          await service.observe(accountKey, message.rows);
          for (const row of message.rows) subjects.add(row.subjectId);
        }
      });
      pendingWrites = update.then(
        () => {},
        () => {},
      );
      if ((await update) === null) return null;
      const tabs = await chrome.tabs.query({ url: "https://kosmora.io/*" });
      await Promise.allSettled(
        tabs.flatMap((tab) =>
          tab.id === undefined
            ? []
            : [
                chrome.tabs.sendMessage(
                  tab.id,
                  {
                    requestId: crypto.randomUUID(),
                    op: "listingCacheChanged",
                    ids: subjects.size ? [...subjects] : undefined,
                    accountKey,
                  },
                  { frameId: 0 },
                ),
              ],
        ),
      );
      return null;
    })().then(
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
}
