import { describe, it, expect } from "vitest";
import { acquired, questProgress, requestedCards } from "../../src/content/focus-session";
import { layout, layoutReads, readLayout, effectiveLayout } from "../../src/shared/card-layout";
import {
  allowed,
  coverage,
  rank,
  hits,
  type Catalog,
  type Chase,
  type Prices,
} from "../../src/shared/focus";
import { validateCatalog, validatePrices, yesterday } from "../../src/shared/focus-data";
import {
  createBackup,
  applyImport,
  prepareImport,
  parseBackup,
  serializeBackup,
} from "../../src/shared/backup";
import { defaults, parseSettings, SETTINGS_KEY } from "../../src/shared/settings";
import { eligibleListing, type Candidate } from "../../src/kosmora/overlay-listings";
import { COPY_A, COPY_B, OPENING } from "../fixtures/data";
const target = (subjectId: string): Chase => ({
  subjectId,
  finish: "any",
  requireNumberOne: false,
  collected: false,
});
const catalog: Catalog = {
  schemaVersion: 1,
  complete: true,
  coverage: { Epic: 7 },
  generatedAt: new Date().toISOString(),
  revision: "1",
  families: ["a", "b", "c", "d", "human-history.piracy"].map((id) => ({
    id,
    name: id,
    focusable: true,
  })),
  subjects: [["a", "b"], ["a", "c"], ["b"], ["c"], ["d"], ["a"], ["human-history.piracy"]].map(
    (families, i) => ({
      id: String(i + 1),
      name: "card" + i,
      rarity: "Epic",
      families,
      quests: i === 5 ? [] : ["q", "q2"],
    }),
  ),
};
describe("Family Recommendations", () => {
  it("maximizes ordered coverage without greedily using the first family", () => {
    const list = catalog.subjects.slice(0, 5).map((c) => target(c.id));
    expect(coverage(catalog, list).best).toEqual(["b", "c", "d"]);
    expect(coverage(catalog, [target("7"), target("9")]).targets.map((t) => t.reason)).toEqual([
      "No eligible family",
      "Unknown membership",
    ]);
    expect(
      coverage(catalog, [...list.map((c) => ({ ...c, collected: true })), target("1")]).best,
    ).toEqual(["a"]);
  });
  it("scores unique subjects against the full pool and blocks incomplete prices", () => {
    const prices: Prices = {
      schemaVersion: 1,
      reportDate: yesterday(),
      revision: "p",
      plainSalesOnly: true,
      prices: Object.fromEntries(
        catalog.subjects.map((s) => [
          s.id,
          { volume: s.id === "5" ? 100 : 10, sales: 2, estimated: false, sourceDate: yesterday() },
        ]),
      ),
    };
    expect(
      rank(catalog, "Epic", "mine", [], new Set(["1", "2"]), prices).picks[0].score,
    ).toBeCloseTo(2 / Math.sqrt(3));
    expect(rank(catalog, "Epic", "volume", ["c"], undefined, prices).proposed).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(rank(catalog, "Epic", "profit", [], undefined, prices).picks[0].score).toBe(50);
    delete prices.prices["3"];
    expect(rank(catalog, "Epic", "profit", [], undefined, prices).complete).toBe(false);
    expect(rank(catalog, "Epic", "volume", [], undefined, prices).complete).toBe(true);
    expect(() => validatePrices({ ...prices, reportDate: "2020-01-01" })).toThrow();
    expect(validateCatalog(catalog)).toBe(catalog);
    expect(() => validateCatalog({ ...catalog, coverage: { Epic: 8 } })).toThrow();
    expect(() => validateCatalog({ ...catalog, complete: false })).toThrow();
    expect(() => validateCatalog({ ...catalog, families: [] })).toThrow();
  });
  it("deduplicates unearned stars, ignores unfollowed quests and excludes incomplete requests", () => {
    expect(
      questProgress({
        quests: [
          {
            state: "following",
            stars: [
              { subjectId: "42", lit: false },
              { subjectId: "41", lit: true },
            ],
          },
          { state: "open", stars: [{ subjectId: "43", lit: false }] },
        ],
      }).missing,
    ).toEqual(new Set(["42"]));
    const row = { status: "drawn", subjectId: "42", card: { name: "Light" } };
    expect(requestedCards({ requests: [row, row] })).toHaveLength(1);
    expect(() => requestedCards({ requests: [row], nextOffset: 1 })).toThrow();
  });
  it("requires finish and serial on the same acquired copy and excludes unknown values", () => {
    const c: Chase = { ...target("42"), finish: "fullart", requireNumberOne: true };
    const mixed = acquired([
      { instanceId: COPY_A, subjectId: "42", fullArt: null, veil: false, serial: 1 },
      { instanceId: COPY_B, subjectId: "42", fullArt: true, serial: 32 },
    ]);
    expect(mixed.some((g) => hits(c, g))).toBe(false);
    expect(hits(c, { ...mixed[1], serial: 1 })).toBe(true);
    expect(hits(c, { ...mixed[1], serial: undefined })).toBe(false);
    expect(hits({ ...c, finish: "plain" }, mixed[0])).toBe(true);
    expect(hits({ ...c, finish: "plain" }, { ...mixed[0], finish: undefined })).toBe(false);
    expect(acquired([{ subjectId: "42", slot: 1 }])).toEqual([]);
  });
});
describe("Overlay permissions", () => {
  it("derives legacy placement without persisting and accepts intentional empty layouts", () => {
    const s = defaults();
    expect(s.overlayClickMode).toBeUndefined();
    expect(s.focusAccounts).toBeUndefined();
    expect(s.overlayLayout).toBeUndefined();
    expect(effectiveLayout({ ...s, showOnSaleOverlay: false }).corners.topLeft).toEqual([]);
    expect(layoutReads({ ...s, overlayLayout: layout() }).showSaleHistoryOverlay).toBe(false);
    expect(readLayout(layout(["median"], ["median", "bidCount"]))?.corners.topRight).toEqual([
      "bidCount",
    ]);
    expect(
      readLayout({ version: 1, corners: { ...layout().corners, center: ["forSale"] } }),
    ).toBeUndefined();
  });
  it("requires an exact copy, verified zero bids and a live cheaper rival", () => {
    const row: Candidate = {
      id: OPENING,
      copyId: COPY_A,
      subjectId: "42",
      finish: "plain",
      bids: 0,
      group: "selling",
      state: "open",
      endsAt: "2099-01-01",
      startPrice: "300",
      competitor: "299",
      rivalId: COPY_B,
      rivalEnds: "2099-01-01",
    };
    expect(eligibleListing(row)).toBeTruthy();
    for (const change of [
      { bids: undefined },
      { bids: 1 },
      { copyId: undefined },
      { competitor: "300" },
      { rivalEnds: "2000-01-01" },
      { state: "sold" },
    ])
      expect(eligibleListing({ ...row, ...change })).toBeFalsy();
  });
});
it("previews and applies only necessary dependencies, keeps local off and appends chases once", async () => {
  const backup = parseBackup(
    serializeBackup(
      createBackup(
        {
          [SETTINGS_KEY]: {
            ...defaults(),
            allowOverlayCancelAndRelist: true,
            focusAccounts: {
              player: { alerts: true, chases: [target("2")] },
              another: { restore: true },
            },
          },
        },
        "2.5.9",
      ),
    ),
  );
  let current: Record<string, unknown> = {
    [SETTINGS_KEY]: {
      ...defaults(),
      focusAccounts: { player: { enabled: false, chases: [target("1")] } },
    },
  };
  for (const mode of ["merge", "merge", "replace"] as const) {
    const prepared = prepareImport(backup, mode, current);
    expect(prepared.preview.changes.length).toBeGreaterThan(0);
    await applyImport(prepared, {
      get: async () => current,
      set: async (v) => {
        current = { ...current, ...v };
      },
      remove: async () => {},
      QUOTA_BYTES: 1e7,
    });
    const s = parseSettings(current[SETTINGS_KEY]);
    expect(s.overlayClickMode).toBe("contextual");
    expect(s.allowOverlayCancel).toBeUndefined();
    const f = s.focusAccounts!;
    expect(allowed(f.another, "restore")).toBe(true);
    expect(allowed(f.another, "alerts")).toBe(false);
    expect(allowed(f.player, "alerts")).toBe(mode === "replace");
    expect(f.player.chases?.map((c) => c.subjectId)).toEqual(
      mode === "replace" ? ["2"] : ["1", "2"],
    );
  }
});

it("shows conflict repairs independently and keeps dormant seller actions off", async () => {
  const backup = createBackup(
    {
      [SETTINGS_KEY]: {
        ...defaults(),
        allowOverlayCancelAndRelist: true,
        focusAccounts: { player: { alerts: true } },
      },
    },
    "2.5.9",
  );
  const current = {
    [SETTINGS_KEY]: {
      ...defaults(),
      overlayClickMode: "direct",
      allowOverlayCancel: true,
      focusAccounts: { player: { enabled: false } },
    },
  };
  const preview = prepareImport(backup, "merge", current).preview;
  expect(preview.repairs.map((r) => r.id)).toEqual([
    "Card Overlays/allowOverlayCancelAndRelist",
    "player/alerts",
  ]);
  for (const approved of [[], ["player/alerts"], ["Card Overlays/allowOverlayCancelAndRelist"]]) {
    const prepared = prepareImport(backup, "merge", current, approved);
    let result = defaults();
    await applyImport(prepared, {
      get: async () => current,
      set: async (v) => {
        result = parseSettings(v[SETTINGS_KEY]);
      },
      remove: async () => {},
      QUOTA_BYTES: 1e7,
    });
    const seller = approved.includes("Card Overlays/allowOverlayCancelAndRelist");
    expect(result.overlayClickMode).toBe(seller ? "contextual" : "direct");
    expect(result.allowOverlayCancelAndRelist).toBe(seller);
    expect(result.allowOverlayCancel).toBe(!seller);
    expect(allowed(result.focusAccounts!.player, "alerts")).toBe(
      approved.includes("player/alerts"),
    );
    expect(allowed(result.focusAccounts!.player, "restore")).toBe(false);
  }
});
it("matches exhaustive ordered coverage for intersecting interests and equivalent families", () => {
  for (let k = 0; k < 30; k++) {
    const families = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: "Family " + i,
      focusable: true,
    }));
    const subjects = Array.from({ length: 10 }, (_, i) => ({
      ...catalog.subjects[0],
      id: String(i + 1),
      families: families
        .filter((_, j) => (k * 29 + i * 79 + j * 37 + i * j * 5) % 17 < 5)
        .map((f) => f.id),
    }));
    const plan = coverage(
      { ...catalog, subjects, families },
      subjects.map((s) => target(s.id)),
    );
    const score = (choice: string[]) =>
      subjects.reduce((v, s) => v * 2 + Number(s.families.some((f) => choice.includes(f))), 0);
    let best = 0;
    for (const a of families)
      for (const b of families)
        for (const c of families) best = Math.max(best, score([a.id, b.id, c.id]));
    expect(score(plan.best)).toBe(best);
  }
});
