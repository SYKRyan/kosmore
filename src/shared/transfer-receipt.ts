import { listingCopyId } from "../kosmora/my-listings";
import { validCardId } from "./services";

// Only completed, account-relative transfers. Offers, drafts and generic
// successes cannot establish which side owns a copy.
export function transferReceipt(raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  const row = raw as Record<string, unknown>;
  const id = listingCopyId(row.id);
  if (
    !id ||
    row.state !== "completed" ||
    typeof row.handle !== "string" ||
    !/^\w{1,24}$/.test(row.handle)
  )
    return;
  const seen = new Set<string>();
  const parse = (items: unknown) => {
    if (!Array.isArray(items) || items.length > 500) return;
    const copies = [];
    for (const item of items) {
      const copyId = listingCopyId(item?.instanceId ?? item?.copyId);
      const subjectId = String(item?.subjectId);
      if (
        !copyId ||
        !validCardId(subjectId) ||
        seen.has(copyId) ||
        typeof item.veil !== "boolean" ||
        typeof item.fullArt !== "boolean"
      )
        return;
      seen.add(copyId);
      copies.push({ subjectId, copyId, veil: item.veil, fullArt: item.fullArt });
    }
    return copies;
  };
  const sent = parse(row.sent),
    received = parse(row.received);
  if (!sent || !received || !seen.size) return;
  return { id, handle: row.handle.toLowerCase(), state: "completed", sent, received };
}
