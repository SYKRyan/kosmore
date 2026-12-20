import { expect, it } from "vitest";
import { byQuestRarity, parseQuestRosters, parseQuestSubjects } from "../../src/kosmora/quests";
import { questCatalog } from "../fixtures/quests";

it("includes unfollowed quests and lit stars without inferring membership from inventory", () => {
  expect(parseQuestSubjects(questCatalog)).toEqual(["42", "44"]);
  expect(parseQuestSubjects({ quests: [] })).toEqual([]);
  expect(
    parseQuestSubjects({
      quests: [
        {
          id: "duplicate",
          stars: [{ subjectId: "00042" }, { subjectId: "42" }],
        },
      ],
    }),
  ).toEqual(["42"]);
});
it("preserves quest order, normalizes card IDs and keeps unnamed stars for batched lookup", () => {
  expect(
    parseQuestRosters({
      quests: [
        {
          id: "night-sky",
          stars: [{ subjectId: "044", card: { name: "Moon" } }, { subjectId: "42" }],
        },
      ],
    }),
  ).toEqual([{ name: "Night Sky", cards: [{ id: "44", name: "Moon" }, { id: "42" }] }]);
  expect(() => parseQuestRosters({ quests: [], nextOffset: 4 })).toThrow();
});
it("orders quest stars from Mythic to Common, retaining ties and leaving unknowns last", () => {
  const [quest] = parseQuestRosters({
    quests: [
      {
        id: "stars",
        stars: [
          { subjectId: "1", rarity: "Uncommon" },
          { subjectId: "2", rarity: "Unknown" },
          { subjectId: "3", card: { rarity: "Mythic" } },
          { subjectId: "4", subject: { rarity: "Rare" } },
          { subjectId: "5", subjectRarity: "Common" },
          { subjectId: "6", rarity: "Legendary" },
          { subjectId: "7", rarity: "Mythic" },
          { subjectId: "8", rarity: "Epic" },
        ],
      },
    ],
  });
  expect(quest.cards.sort(byQuestRarity).map((card) => card.id)).toEqual([
    "3",
    "7",
    "6",
    "8",
    "4",
    "1",
    "5",
    "2",
  ]);
});
it("rejects missing catalogs, malformed quests and invalid subject IDs", () => {
  for (const data of [
    {},
    { quests: null },
    { quests: [{}] },
    { quests: [{ id: "q", stars: [{ subjectId: "invalid" }] }] },
  ])
    expect(() => parseQuestSubjects(data)).toThrow();
});
