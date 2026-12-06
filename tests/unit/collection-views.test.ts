import { describe, expect, it } from "vitest";
import {
  accountViews,
  appliedFilters,
  hasExpertEye,
  matchesView,
  preferredView,
  readCollections,
  viewPath,
  type CollectionView,
} from "../../src/shared/collection-views";
import {
  applyViewChange,
  mergeViews,
  viewConflict,
} from "../../src/shared/collection-write";
import {
  createBackup,
  prepareImport,
  applyImport,
  validateBackup,
} from "../../src/shared/backup";
import { defaults, parseSettings, SETTINGS_KEY } from "../../src/shared/settings";
import { snapshotOverlays } from "../../src/shared/collection-overlay-settings";
import {
  readTooltipOverride,
  snapshotTooltip,
} from "../../src/shared/collection-tooltip-settings";
import {
  publishCollectionSelection,
  settingsWithViewOverrides,
} from "../../src/content/collection-overlay-context";
const view: CollectionView = {
  id: "available",
  name: "Available",
  enabled: true,
  includeSearch: false,
  filters: { status: "available", sort: "interest" },
};
const list = { views: [view], last: view.id };
describe("Collection Views", () => {
  it("isolates overlay settings by account, selection, route and enabled switches", () => {
    const global = defaults();
    const overrides = {
      enabled: true,
      settings: {
        ...snapshotOverlays(global),
        showQuestOverlay: !global.showQuestOverlay,
      },
    };
    const custom = { ...view, overlays: overrides };
    global.collectionViews = { alice: { last: view.id, views: [custom] } };
    history.replaceState(null, "", "/collection");
    publishCollectionSelection("alice", view.id);
    try {
      expect(settingsWithViewOverrides(global).showQuestOverlay).toBe(
        overrides.settings.showQuestOverlay,
      );
      expect(
        validateBackup(createBackup({ [SETTINGS_KEY]: global }, "2.1.29"))
          .settings.collectionViews.alice.views[0].overlays,
      ).toEqual(overrides);
      expect(global.showQuestOverlay).not.toBe(
        overrides.settings.showQuestOverlay,
      );
      overrides.enabled = false;
      expect(settingsWithViewOverrides(global)).toBe(global);
      overrides.enabled = true;
      custom.enabled = false;
      expect(settingsWithViewOverrides(global)).toBe(global);
      custom.enabled = true;
      history.replaceState(null, "", "/albums");
      expect(settingsWithViewOverrides(global)).toBe(global);
      history.replaceState(null, "", "/collection");
      publishCollectionSelection("bob", view.id);
      expect(settingsWithViewOverrides(global)).toBe(global);
    } finally {
      publishCollectionSelection("", null);
      history.replaceState(null, "", "/");
    }
  });
  it("round trips independent tooltip and overlay preferences and rejects invalid sizing", () => {
    const global = defaults();
    const tooltip = {
      enabled: true,
      settings: { ...snapshotTooltip(global), hoverDelayMs: 1280 },
    };
    const overlays = {
      enabled: true,
      settings: { ...snapshotOverlays(global), showQuestOverlay: false },
    };
    global.collectionViews = {
      alice: { last: view.id, views: [{ ...view, tooltip, overlays }] },
    };
    const restored = validateBackup(
      createBackup({ [SETTINGS_KEY]: global }, "2.1.33"),
    ).settings;
    expect(restored.collectionViews.alice.views[0]).toMatchObject({
      tooltip,
      overlays,
    });
    expect(
      readTooltipOverride({
        enabled: true,
        settings: { ...tooltip.settings, popupWidth: 0 },
      }),
    ).toBeUndefined();
    history.replaceState(null, "", "/collection");
    publishCollectionSelection("alice", view.id);
    try {
      expect(settingsWithViewOverrides(global)).toMatchObject({
        hoverDelayMs: 1280,
        showQuestOverlay: false,
      });
      tooltip.enabled = false;
      expect(settingsWithViewOverrides(global)).toMatchObject({
        hoverDelayMs: global.hoverDelayMs,
        showQuestOverlay: false,
      });
    } finally {
      publishCollectionSelection("", null);
      history.replaceState(null, "", "/");
    }
  });
  it("captures native remembered filters or explicit query filters only", () => {
    localStorage.setItem(
      "kosmora.ui.u.alice.collection.filters",
      JSON.stringify({
        questAll: "hide",
        quest: "1",
        q: "stale",
        fullArt: "hide",
        rarity: "Mythic,Common",
      }),
    );
    expect(appliedFilters("", "alice")).toEqual({
      questAll: "hide",
      quest: "1",
      fullArt: "hide",
      rarity: "Common,Mythic",
    });
    expect(appliedFilters("?q=Mars&status=available&page=1", "alice")).toEqual({
      q: "Mars",
      status: "available",
    });
    expect(appliedFilters("", "bob")).toEqual({});
  });
  it("restores default, optional search and effective median sort without altering a saved view", () => {
    expect(viewPath({ ...view, filters: { q: "Mars" } }, false)).toBe(
      "/collection?sort=newest",
    );
    const median = {
      ...view,
      filters: { q: "Mars", sort: "median" },
      includeSearch: true,
    };
    expect(viewPath(median, false)).toBe("/collection?q=Mars");
    expect(viewPath(median, true)).toContain("sort=median");
    expect(matchesView(median, { q: "Mars" }, false)).toBe(true);
    expect(matchesView(view, { ...view.filters, q: "Mars" }, false)).toBe(
      false,
    );
    expect(
      matchesView({ ...view, filters: {} }, { sort: "newest" }, false),
    ).toBe(true);
    expect(
      preferredView({
        views: [{ ...view, id: "off", enabled: false }, view],
        last: "off",
      }),
    ).toEqual(view);
    expect(
      hasExpertEye({
        paths: [
          { ranks: [{ owned: "other", options: [{ id: "trader.4a" }] }] },
        ],
      }),
    ).toBe(false);
    expect(
      hasExpertEye({
        paths: [
          { ranks: [{ owned: "trader.4a", options: [{ id: "trader.4a" }] }] },
        ],
      }),
    ).toBe(true);
  });
  it("keeps concurrent selections and independent view edits, detects shortcut collisions", () => {
    const newer = { ...view, id: "second" },
      base = { ...list, views: [view, newer] },
      edited = { ...base, views: [{ ...view, name: "Updated" }, newer] };
    expect(mergeViews(base, edited, { ...base, last: "second" })).toMatchObject(
      { last: "second", views: edited.views },
    );
    expect(() =>
      mergeViews(base, edited, {
        ...base,
        views: [{ ...view, name: "Another edit" }, newer],
      }),
    ).toThrow(/another tab/);
    const settings = defaults();
    applyViewChange(settings, {
      account: "alice",
      base: { views: [], last: null },
      edited: list,
    });
    expect(accountViews(settings.collectionViews, "bob").views).toEqual([]);
    const shortcut = {
      code: "KeyQ",
      ctrl: false,
      shift: false,
      alt: true,
      meta: false,
    };
    settings.collectionViews.alice.views[0].shortcut = shortcut;
    settings.hotkeys.home = shortcut;
    expect(viewConflict(settings)).toContain("Available");
    expect(() =>
      readCollections({ alice: { views: [{ ...view, name: 7 }] } }, true),
    ).toThrow();
  });
  it("round trips views, merges by account, preserves preferences on legacy merge and replaces on restore", async () => {
    const s = defaults();
    s.collectionViews = { alice: list };
    const backup = createBackup({ [SETTINGS_KEY]: s }, "2.1.26");
    expect(backup.settings.collectionViews.alice).toEqual(list);
    const old = JSON.parse(JSON.stringify(backup));
    for (const k of Object.keys(old.settings))
      if (k.startsWith("collectionViews")) delete old.settings[k];
    const original = {
      ...defaults(),
      collectionViews: { bob: list },
      collectionViewsPinned: false,
    };
    for (const [source, mode, expected] of [
      [backup, "merge", ["alice", "bob"]],
      [old, "merge", ["bob"]],
      [backup, "replace", ["alice"]],
    ] as const) {
      let values: Record<string, unknown> = { [SETTINGS_KEY]: original };
      const prepared = prepareImport(validateBackup(source), mode, values);
      expect(prepared.preview.collectionViews).toBe(source === old ? 0 : 1);
      await applyImport(prepared, {
        get: async () => values,
        set: async (data) => {
          values = { ...values, ...data };
        },
        remove: async () => {},
        QUOTA_BYTES: 1e7,
      });
      const saved = values[SETTINGS_KEY] as typeof s;
      expect(Object.keys(saved.collectionViews).sort()).toEqual(expected);
      if (source === old) expect(saved.collectionViewsPinned).toBe(false);
    }
  });
  it("preserves a custom icon through backup and opens views saved before icons existed", () => {
    const settings = defaults();
    settings.collectionViews = {
      alice: {
        last: view.id,
        views: [
          { ...view, icon: "collections_bookmark" },
          { ...view, id: "legacy" },
        ],
      },
    };
    const backup = createBackup({ [SETTINGS_KEY]: settings }, "2.1.27");
    expect(validateBackup(backup).settings.collectionViews).toEqual(
      settings.collectionViews,
    );
  });
});
it("collection restore defaults to off and respects saved preferences", () => {
  expect(defaults().collectionViewsRestore).toBe(false);
  expect(parseSettings({ schemaVersion: 1 }).collectionViewsRestore).toBe(false);
  for (const saved of [true, false])
    expect(parseSettings({ schemaVersion: 1, collectionViewsRestore: saved }).collectionViewsRestore).toBe(saved);
});
