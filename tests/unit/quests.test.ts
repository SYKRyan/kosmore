import { expect, it } from "vitest";
import { parseQuestRosters, parseQuestSubjects } from "../../src/kosmora/quests";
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
it("rejects missing catalogs, malformed quests and invalid subject IDs", () => {
  for (const data of [
    {},
    { quests: null },
    { quests: [{}] },
    { quests: [{ id: "q", stars: [{ subjectId: "invalid" }] }] },
  ])
    expect(() => parseQuestSubjects(data)).toThrow();
});
