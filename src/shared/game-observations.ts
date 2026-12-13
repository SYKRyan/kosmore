import { parseFamilyChoices } from "../kosmora/families";
import { parseFriends } from "../kosmora/friends";
import { parseFamilyCounts, parseMilestones } from "../kosmora/fusion";
import { hasExpertEye } from "./collection-views";
import { validCardId } from "./services";
import { uuid } from "../kosmora/contracts";

export const RELAY_LIMIT = "kosmore.native429";
export const RELAY_FACTS = "kosmore.gameFacts";
export const FACT_PATHS = [
  "/api/friends",
  "/api/atlas/families",
  "/api/talents3",
  "/api/me/families",
  "/api/families",
  "/api/fusion/copies",
];
export const ALBUM_WRITE = /^\/api\/albums\/([0-9a-f-]{36})\/items(?:\/([1-9]\d{0,17}))?$/i;
export interface FactMessage {
  type: typeof RELAY_FACTS;
  path: string;
  startedAt: number;
  data: unknown;
}

// Only the normalized subset needed by the extension crosses the page boundary.
// The receiving isolated world validates it again before persisting anything.
export function gameFacts(path: string, raw: unknown) {
  const data = raw as Record<string, unknown>;
  const url = new URL(path, "https://kosmora.io");
  switch (url.pathname) {
    case "/api/friends":
      if (
        url.search ||
        data.nextCursor ||
        data.hasMore ||
        (data.total !== undefined &&
          (!Array.isArray(data.friends) || data.total !== data.friends.length))
      )
        return;
      return { friends: parseFriends(raw).map(({ handle }) => ({ handle })) };
    case "/api/atlas/families":
      if (url.search || data.nextCursor || data.hasMore) return;
      return {
        domains: parseFamilyChoices(raw).map(({ id, name, domainId, domainName }) => ({
          id: domainId,
          name: domainName,
          families: [{ id, name }],
        })),
      };
    case "/api/families":
      if (!url.search) return { milestones: parseMilestones(raw).map((count) => ({ count })) };
      return;
    case "/api/me/families":
      return {
        families: [...parseFamilyCounts(raw)].map(([id, collected]) => ({ id, collected })),
        total: Number.isSafeInteger(data.total) ? data.total : undefined,
      };
    case "/api/talents3":
      if (!url.search && Array.isArray(data.paths))
        return { expert: hasExpertEye(raw as Parameters<typeof hasExpertEye>[0]) };
      return;
    case "/api/fusion/copies": {
      const rows = data.copies ?? data.items;
      if (!Array.isArray(rows)) return;
      const items = rows.flatMap((row) => {
        const subjectId = String(
          row?.subjectId ??
            row?.card?.subjectId ??
            data.subjectId ??
            url.searchParams.get("subject") ??
            url.searchParams.get("subjectId"),
        );
        if (!validCardId(subjectId)) return [];
        try {
          return [
            {
              card: {
                subjectId,
                name: typeof row.card?.name === "string" ? row.card.name : undefined,
                rarity: typeof row.card?.rarity === "string" ? row.card.rarity : undefined,
                fullArt: row.card?.fullArt === true || row.fullArt === true,
              },
              copy: uuid(row.instanceId ?? row.copyId ?? row.copy ?? row.id),
              serial: Number.isSafeInteger(row.serial) ? row.serial : undefined,
              veil: typeof row.veil === "boolean" ? row.veil : undefined,
              oneCopy: true,
            },
          ];
        } catch {
          return [];
        }
      });
      if (items.length) return { items };
    }
  }
}
