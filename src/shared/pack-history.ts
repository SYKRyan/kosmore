import { object, parseOpening, uuid } from "../kosmora/contracts";
import type { OpeningCard } from "./types";

export const HISTORY_LIMIT = 500;
export const HISTORY_RELAY = "kosmore.packAction";
export interface HistoryCard extends OpeningCard {
  name?: string;
  image?: string;
}
export interface PackAction {
  at: number;
  batch: boolean;
  ids: string[];
  cards: HistoryCard[];
}
export interface RecapFace {
  subjectId: string;
  name?: string;
  image?: string;
  veil: boolean;
  fullArt: boolean;
  serial?: number;
}
export type HistoryRequest =
  | { kind: "record"; action: PackAction }
  | { kind: "complete"; ids: string[]; faces: RecapFace[] }
  | { kind: "read"; index: number };
export interface HistoryPage {
  count: number;
  index: number;
  action?: PackAction;
}

export function historyImage(id: string, raw: unknown) {
  if (typeof raw !== "string" || !raw || raw.length > 1024) return;
  try {
    const url = new URL(raw, "https://kosmora.io");
    if (url.origin === "https://kosmora.io" && url.pathname.startsWith("/media/cards/" + id + "/"))
      return url.pathname;
  } catch {
    /* Ignore malformed artwork. */
  }
}

// Only transfer card fields needed by history across the page-world boundary.
export function openingPayload(raw: unknown, singleId?: string) {
  const data = object(raw);
  const packs = singleId ? [data] : Array.isArray(data.packs) ? data.packs : [];
  return packs.flatMap((value) => {
    const pack = object(value);
    if (pack.ok === false || (!singleId && pack.ok !== true) || (singleId && pack.stopped))
      return [];
    const opening = object(pack.opening ?? pack);
    if (!Array.isArray(opening.cards) || !opening.cards.length) return [];
    return [
      {
        id: singleId ?? opening.id ?? pack.openingId,
        cards: opening.cards.map((value) => {
          const c = object(value),
            face = object(c.card ?? {});
          return {
            slot: c.slot,
            subjectId: c.subjectId ?? face.subjectId,
            instanceId: c.instanceId,
            rarity: c.rarity ?? face.rarity,
            serial: c.serial,
            veil: c.veil,
            card: {
              fullArt: !!(c.fullArt ?? face.fullArt),
              name: face.name ?? c.name,
              image: face.imageUrl ?? face.imagePath ?? face.image ?? c.imageUrl,
            },
          };
        }),
      },
    ];
  });
}

export function parseAction(data: unknown): PackAction {
  const { at, batch, packs } = object(data);
  if (
    typeof at !== "number" ||
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at > Date.now() ||
    typeof batch !== "boolean" ||
    !Array.isArray(packs) ||
    !packs.length ||
    packs.length > 200 ||
    (!batch && packs.length !== 1)
  )
    throw Error("Invalid pack action.");
  const ids: string[] = [];
  const cards: HistoryCard[] = [];
  const copies = new Set<string>();
  for (const pack of packs) {
    const id = uuid(pack.id).toLowerCase();
    if (
      ids.includes(id) ||
      !Array.isArray(pack.cards) ||
      !pack.cards.length ||
      pack.cards.length > 200
    )
      throw Error("Invalid pack.");
    ids.push(id);
    const slots = new Set<number>();
    const entries = parseOpening(pack).map((card, i) => {
      const face = object(pack.cards[i].card ?? {});
      if (slots.has(card.slot) || copies.has(card.instanceId) || card.rarity.length > 40)
        throw Error("Invalid card in opening.");
      copies.add(card.instanceId);
      slots.add(card.slot);
      return {
        ...card,
        openingId: id,
        name: typeof face.name === "string" ? face.name.trim().slice(0, 160) : undefined,
        image: historyImage(card.subjectId, face.image),
      };
    });
    cards.push(...entries.sort((a, b) => a.slot - b.slot));
  }
  return { at, batch, ids, cards };
}

export function recapIds(query: string) {
  const p = new URLSearchParams(query);
  if (p.get("replay") === "1") return [];
  const held = new Set(p.get("held")?.toLowerCase().split(","));
  try {
    return (p.get("batch") || p.get("id") || p.get("resume") || "")
      .toLowerCase()
      .split(",")
      .map(uuid)
      .filter((id) => !held.has(id));
  } catch {
    return [];
  }
}
