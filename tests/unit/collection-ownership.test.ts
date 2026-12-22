import { stackCounts, mergeStacks, fusionStacks } from "../../src/shared/finish-ownership";
import { it, expect } from "vitest";
import { CollectionPages } from "../../src/shared/collection-ownership";
import { mergeOwnership } from "../../src/shared/ownership-observation";
import { currentCollectionDetails, ownsObservedCopy } from "../../src/pricing-collection";
import { parseInsights } from "../../src/kosmora/contracts";
import { card, COPY_A, COPY_B } from "../fixtures/data";

const row = (quantity: number, veil = false) => ({
  card: { subjectId: "42", fullArt: false },
  quantity,
  veil,
});
const path = "/api/collection?sort=recent&split=1";
const grid = (items: unknown[], nextCursor: string | null = null) => ({ items, nextCursor });
it("establishes a subject-wide total independently from complete copy IDs", () => {
  const pages = new CollectionPages();
  expect(pages.observe(path, grid([row(1)]), 20)).toMatchObject([
    { subject: "42", at: 20, minimum: 1, exact: true, finishes: { plain: 1 } },
  ]);
  expect(pages.observe(path, grid([row(2)]), 15)).toEqual([]);
  const [both] = pages.observe(path, grid([row(1), row(1, true)]), 30);
  expect(both).toMatchObject({ minimum: 2, exact: true, finishes: { plain: 1, veil: 1 } });
  expect(both.ids).toBeUndefined();
  const [multiple] = pages.observe(
    path,
    grid([row(1), row(1, true), { ...row(3), card: { subjectId: 42, fullArt: true } }]),
    31,
  );
  expect(multiple.minimum).toBe(5);
});
it("requires a continuous cursor chain and deduplicates overlapping pages", () => {
  const pages = new CollectionPages();
  const [first] = pages.observe(path, grid([row(1)], "abc"), 1);
  expect(first.exact).toBe(false);
  const [last] = pages.observe(path + "&cursor=abc", grid([row(1), row(1, true)]), 2);
  expect(last).toMatchObject({ minimum: 2, exact: true, at: 1 });
  expect(pages.observe(path + "&cursor=missing", grid([row(1)]), 3)[0].exact).toBe(false);
  pages.observe(path, grid([row(1)], "next"), 4);
  expect(pages.observe(path + "&cursor=next", grid([]), 5)[0]).toMatchObject({
    minimum: 1,
    exact: true,
  });
});
it.each([
  "veil=1",
  "status=available",
  "album=none",
  "fullArt=hide",
  "provenance=fusion",
  "numberOne=1",
  "modified=1",
  "duplicates=none",
  "unknownFilter=true",
  "page=1",
])("retains only a minimum for %s", (filter) => {
  const pages = new CollectionPages();
  expect(pages.observe(path + "&" + filter, grid([row(1)]), 10)[0]).toMatchObject({
    minimum: 1,
    exact: false,
  });
});
it("keeps incomplete metadata and availability from becoming total ownership", () => {
  const pages = new CollectionPages();
  expect(pages.observe(path, { items: [row(1)] }, 1)[0].exact).toBe(false);
  expect(
    pages.observe(path, grid([{ ...row(1), quantity: undefined, available: 1 }]), 2)[0].exact,
  ).toBe(false);
  expect(pages.observe(path + "&sendable=1", grid([row(1)]), 3)).toEqual([]);
  expect(pages.observe(path, grid([row(1), null]), 4)[0].exact).toBe(false);
});
it("identifies individual copies without counting the same ID twice", () => {
  const pages = new CollectionPages();
  const a = { ...row(1), oneCopy: true, copy: COPY_A };
  const b = { ...a, copy: COPY_B };
  const [counts] = pages.observe(path, grid([a, b, a]), 10);
  expect(counts).toMatchObject({ minimum: 2, exact: true, ids: [COPY_A, COPY_B] });
  const membership = mergeOwnership(undefined, 0, 10, {
    minimum: 2,
    exact: true,
    finishes: { plain: 2 },
  });
  expect(membership.exact).toBe(true);
  const after = mergeOwnership(membership, 10, 11, undefined, [], [COPY_A]);
  expect(after.minimum).toBe(1);
  expect(after.exact).toBeFalsy();
});

it("retains compatible metadata without guessing which of two copies remains", () => {
  const native = parseInsights(card());
  native.copies.push({ ...native.copies[0], id: COPY_B });
  const record = { account: "fixtureplayer", subject: "42" };
  const details = { ...record, key: "details", at: 10, native };
  const count = {
    ...record,
    key: "ownership",
    at: 20,
    ownership: { minimum: 1, exact: true, finishes: { plain: 1 } },
  };
  expect(currentCollectionDetails(details, count)).toMatchObject({
    copiesKnown: false,
    copies: [],
  });
  expect(native.copies).toHaveLength(2);
  expect(ownsObservedCopy(COPY_A, details, count)).toBe(false);
  expect(ownsObservedCopy(COPY_B, details, count)).toBe(false);
  const identified = { ...count, ownership: { ...count.ownership, ids: [COPY_B] } };
  expect(ownsObservedCopy(COPY_A, details, identified)).toBe(false);
  expect(ownsObservedCopy(COPY_B.toUpperCase(), details, identified)).toBe(true);
  expect(currentCollectionDetails(details, identified)?.copies).toEqual([native.copies[1]]);
  expect(currentCollectionDetails(details, { ...count, at: 5 })).toBe(native);
  native.copies[1].variant = { fullArt: false, veil: true };
  expect(currentCollectionDetails(details, count)?.copies).toEqual([native.copies[0]]);
});

it("tracks a specific pull through gains, losses and replays without inferring ownership from a replay", () => {
  const record = { account: "fixtureplayer", subject: "42" };
  const replay = {
    ...record,
    source: "pack opening" as const,
    at: 40,
    key: COPY_A,
    target: { subjectId: "42", name: "Lights", copyId: COPY_A },
  };
  expect(ownsObservedCopy(COPY_A, undefined, undefined, replay)).toBe(false);
  const ownership = mergeOwnership(undefined, -1, 10, undefined, [COPY_A, COPY_B]);
  const acquired = { ...record, key: "ownership", at: 10, source: "fusion" as const, ownership };
  expect(ownsObservedCopy(COPY_A, undefined, acquired)).toBe(true);
  const lost = {
    ...acquired,
    at: 20,
    ownership: mergeOwnership(ownership, 10, 20, undefined, [], [COPY_A]),
  };
  expect(ownsObservedCopy(COPY_A, undefined, lost, replay)).toBe(false);
  expect(ownsObservedCopy(COPY_B, undefined, lost)).toBe(true);
  const details = { ...record, key: "details", at: 30, native: parseInsights(card()) };
  expect(ownsObservedCopy(COPY_A, details, lost, replay)).toBe(true);
  expect(ownsObservedCopy(COPY_B, details, lost)).toBe(false);
  expect(ownsObservedCopy(COPY_A, undefined, lost, { ...replay, source: "collection grid" })).toBe(
    true,
  );
});

it("does not transfer pre-verification copy IDs through later cursors", () => {
  const pages = new CollectionPages();
  pages.observe(path, grid([{ ...row(1), copy: COPY_A }], "next"), 1, false);
  const [count] = pages.observe(
    path + "&cursor=next",
    grid([{ ...row(1, true), copy: COPY_B }]),
    2,
  );
  expect(count).toMatchObject({ minimum: 2, exact: true, at: 1 });
  expect(count.ids).toBeUndefined();
});
it("does not complete an older page chain with a cursor from different filters", () => {
  const pages = new CollectionPages();
  pages.observe(path, grid([row(1)], "next"), 1);
  const [count] = pages.observe(path + "&cursor=next&veil=1", grid([row(1, true)]), 2);
  expect(count).toMatchObject({ minimum: 1, exact: false });
  expect(pages.complete).toBe(false);
});

it("takes each native split stack at its own request time without waiting for the final cursor", () => {
  const pages = new CollectionPages();
  const [plain] = pages.observe(path, grid([row(2)], "next"), 10);
  expect(plain.stacks).toEqual({ plain: { quantity: 2, at: 10, exact: true } });
  const [both] = pages.observe(path + "&cursor=next", grid([row(1, true)]), 20);
  expect(both.stacks).toMatchObject({
    plain: { quantity: 2, at: 10 },
    veil: { quantity: 1, at: 20 },
  });
  const [shiny] = pages.observe(path + "&veil=1", grid([row(3, true)]), 30);
  expect(shiny.stacks).toEqual({ veil: { quantity: 3, exact: true, at: 30 } });
  const merged = mergeStacks(both.stacks, shiny.stacks);
  const [newPlain] = pages.observe(path, grid([row(1)], "more"), 40);
  expect(mergeStacks(mergeStacks(merged, newPlain.stacks), plain.stacks)).toMatchObject({
    plain: { quantity: 1 },
    veil: { quantity: 3 },
  });
});

it("applies Fusion gains and losses only to matching finishes", () => {
  const plain = { veil: false, fullArt: false },
    shiny = { veil: true, fullArt: false };
  const original = stackCounts({ plain: 2, veil: 1, fullart: 1 }, 1, true);
  expect(fusionStacks(original, 2, false, [shiny], [plain])).toMatchObject({
    plain: { quantity: 1, exact: true },
    veil: { quantity: 2, exact: true },
    fullart: { quantity: 1, exact: true },
  });
});
