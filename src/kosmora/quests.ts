import { object, subjectId, text } from "./contracts";
import { RARITIES, type Rarity } from "./trade-interest";

export interface QuestCard {
  id: string;
  name?: string;
  rarity?: Rarity;
}
export interface QuestRoster {
  name: string;
  cards: QuestCard[];
}

export function questRarity(value: unknown) {
  return RARITIES.find((rarity) => rarity === value);
}

export function byQuestRarity(a: QuestCard, b: QuestCard) {
  const rank = (card: QuestCard) => (card.rarity ? RARITIES.indexOf(card.rarity) : -1);
  return rank(b) - rank(a);
}

function label(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

// GET /quests includes every quest's stars, including unfollowed and lit stars.
// /quests/wanted is narrower: it only describes cards still needed by followed quests.
export function parseQuestRosters(value: unknown): QuestRoster[] {
  const data = object(value);
  if (
    !Array.isArray(data.quests) ||
    data.nextOffset != null ||
    data.nextCursor != null ||
    (data.total != null && data.total !== data.quests.length)
  )
    throw new Error("Kosmora's quest catalog is unavailable.");
  return data.quests.map((item) => {
    const quest = object(item);
    const id = text(quest.id).trim();
    if (!id || !Array.isArray(quest.stars)) throw new Error("Kosmora's quest data is unfamiliar.");
    const name =
      label(quest.name) ??
      label(quest.title) ??
      id.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
    const cards = quest.stars.map((raw) => {
      const star = object(raw);
      const nested = star.card ?? star.subject;
      const card = nested && typeof nested === "object" ? object(nested) : undefined;
      return {
        id: subjectId(star.subjectId),
        name: label(star.name) ?? label(star.subjectName) ?? label(card?.name),
        rarity:
          questRarity(star.rarity) ?? questRarity(star.subjectRarity) ?? questRarity(card?.rarity),
      };
    });
    return { name, cards };
  });
}

export function parseQuestSubjects(value: unknown): string[] {
  return [...new Set(parseQuestRosters(value).flatMap((q) => q.cards.map((card) => card.id)))];
}
