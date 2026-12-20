import { object, subjectId, text } from "./contracts";

export interface QuestRoster {
  name: string;
  cards: { id: string; name?: string }[];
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
      const card = star.card ?? star.subject;
      return {
        id: subjectId(star.subjectId),
        name:
          label(star.name) ??
          label(star.subjectName) ??
          (card && typeof card === "object" ? label(object(card).name) : undefined),
      };
    });
    return { name, cards };
  });
}

export function parseQuestSubjects(value: unknown): string[] {
  return [...new Set(parseQuestRosters(value).flatMap((q) => q.cards.map((card) => card.id)))];
}
