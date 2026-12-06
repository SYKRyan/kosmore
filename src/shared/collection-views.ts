import {
  readOverlayOverride,
  type ViewOverlayOverride,
} from "./collection-overlay-settings";
import { readTooltipOverride, type ViewTooltipOverride } from "./collection-tooltip-settings";
import { validShortcutCode, type Shortcut } from "./hotkeys";

const show = { "1": "Only", hide: "Hide" };
export const collectionChoices: Record<string, Record<string, string>> = {
  duplicates: { only: "Doubles", none: "Single copy" },
  questAll: show,
  quest: show,
  veil: show,
  fullArt: show,
  modified: show,
  numberOne: show,
  status: { available: "Available", escrow: "For sale" },
  provenance: {
    welcome_opening: "Earned packs",
    paid_opening: "Bought packs",
    auction: "Auctions",
    black_market: "Black Market",
    fusion: "Fusion",
  },
  album: { none: "Not in an album yet", some: "In an album" },
  sort: {
    newest: "Newest",
    rarity: "Rarest",
    name: "A to Z",
    interest: "Most interest",
    median: "Median price",
  },
};
export const rarities = [
  "Common",
  "Uncommon",
  "Rare",
  "Epic",
  "Legendary",
  "Mythic",
];
export const collectionFields: Record<string, string> = {
  sort: "Sort by",
  rarity: "Rarity",
  domain: "Domain",
  family: "Family",
  duplicates: "Copies",
  questAll: "Quest cards",
  quest: "Active quest cards",
  veil: "Shiny",
  fullArt: "Full art",
  modified: "Modified copies",
  numberOne: "#1 copies",
  status: "Status",
  provenance: "From",
  album: "Albums",
  q: "Search text",
};
export const collectionSwitches = {
  collectionViewsRestore: "Restore a view on Collection visits",
  collectionViewsControls: "Show controls on Collection",
  collectionViewsPinned: "Pin the tab bar above search",
  collectionViewsCreate: "Show Save As",
  collectionViewsUpdate: "Show Save",
  collectionViewsEdit: "Allow editing, deleting and reordering on Collection",
  collectionViewsHotkeys: "Enable view hotkeys",
  collectionViewsAnywhere: "Use view hotkeys anywhere in Kosmora",
};
export type ViewSwitches = Record<keyof typeof collectionSwitches, boolean>;
export const DEFAULT_VIEW_ICON = "style";
export interface CollectionView {
  id: string;
  name: string;
  icon?: string;
  enabled: boolean;
  includeSearch: boolean;
  filters: Record<string, string>;
  shortcut?: Shortcut;
  overlays?: ViewOverlayOverride;
  tooltip?: ViewTooltipOverride;
}
export interface ViewList {
  views: CollectionView[];
  last: string | null;
}
export type CollectionAccounts = Record<string, ViewList>;
export const emptyViews = (): ViewList => ({ views: [], last: null });
export function accountViews(
  accounts: CollectionAccounts,
  key: string,
): ViewList {
  return Object.hasOwn(accounts, key) ? accounts[key] : emptyViews();
}
export function preferredView(list: ViewList) {
  return (
    list.views.find((v) => v.enabled && v.id === list.last) ??
    list.views.find((v) => v.enabled)
  );
}
export function filterValues(
  input: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(collectionFields)) {
    const value = input[key];
    if (typeof value !== "string" || !value) continue;
    if (key === "rarity") {
      const values = rarities.filter((r) => value.split(",").includes(r));
      if (values.length && values.length < rarities.length)
        out[key] = values.join(",");
    } else if (
      key === "q" ||
      (["domain", "family"].includes(key) && /^[\w.:-]{1,80}$/.test(value)) ||
      Object.hasOwn(collectionChoices[key] ?? {}, value)
    )
      out[key] = value;
  }
  return out;
}
export function appliedFilters(search: string, account: string) {
  const url = new URLSearchParams(search);
  if (Object.keys(collectionFields).some((k) => url.get(k)))
    return filterValues(Object.fromEntries(url));
  try {
    const prefs = JSON.parse(
      localStorage.getItem("kosmora.ui.u." + account + ".collection.filters") ??
        "{}",
    );
    return filterValues({ ...prefs, q: "" });
  } catch {
    return {};
  }
}
export function viewPath(
  view: Pick<CollectionView, "filters" | "includeSearch">,
  expert: boolean,
) {
  const values = filterValues(view.filters);
  if (!view.includeSearch) delete values.q;
  if (values.sort === "median" && !expert) delete values.sort;
  if (!Object.keys(values).length) values.sort = "newest";
  return "/collection?" + new URLSearchParams(values).toString();
}
export function matchesView(
  view: CollectionView,
  filters: Record<string, string>,
  expert: boolean,
) {
  if (filters.q && !view.includeSearch) return false;
  const normalize = (values: Record<string, string>) => {
    const copy = { ...values };
    if (!copy.q && copy.sort === "newest") delete copy.sort;
    return JSON.stringify(Object.entries(copy).sort());
  };
  return (
    normalize(
      Object.fromEntries(
        new URL(viewPath(view, expert), "https://kosmora.io").searchParams,
      ),
    ) === normalize(filters)
  );
}
export function readCollections(
  raw: unknown,
  strict = false,
): CollectionAccounts {
  const result: CollectionAccounts = Object.create(null);
  if (raw === undefined) return result;
  const invalid = () => {
    if (strict) throw new Error("Invalid saved Collection View.");
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    invalid();
    return result;
  }
  for (const [key, list] of Object.entries(raw)) {
    if (!/^[a-z0-9_]{1,24}$/.test(key) || !Array.isArray(list?.views)) {
      invalid();
      continue;
    }
    const value = emptyViews();
    for (const v of list.views) {
      if (
        !v ||
        typeof v.id !== "string" ||
        !/^[\w-]{1,80}$/.test(v.id) ||
        typeof v.name !== "string" ||
        !v.name.trim() ||
        typeof v.enabled !== "boolean" ||
        typeof v.includeSearch !== "boolean" ||
        !v.filters ||
        typeof v.filters !== "object" ||
        Array.isArray(v.filters) ||
        value.views.some((x) => x.id === v.id)
      ) {
        invalid();
        continue;
      }
      const filters = filterValues(v.filters);
      if (
        strict &&
        Object.keys(v.filters).some((k) => filters[k] !== v.filters[k])
      )
        invalid();
      if (!v.includeSearch) delete filters.q;
      const view: CollectionView = {
        id: v.id,
        name: v.name.trim(),
        enabled: v.enabled,
        includeSearch: v.includeSearch,
        filters,
      };
      if (v.icon !== undefined) {
        if (typeof v.icon === "string" && /^[a-z0-9_]{1,100}$/.test(v.icon))
          view.icon = v.icon;
        else invalid();
      }
      if (v.tooltip !== undefined) {
        const tooltip = readTooltipOverride(v.tooltip);
        if (tooltip) view.tooltip = tooltip;
        else invalid();
      }
      if (v.overlays !== undefined) {
        const overrides = readOverlayOverride(v.overlays);
        if (overrides) view.overlays = overrides;
        else invalid();
      }
      if (v.shortcut) {
        const s = v.shortcut;
        if (
          validShortcutCode(s.code) &&
          [s.ctrl, s.alt, s.shift, s.meta].every((x) => typeof x === "boolean")
        )
          view.shortcut = {
            code: s.code,
            ctrl: s.ctrl,
            alt: s.alt,
            shift: s.shift,
            meta: s.meta,
          };
        else invalid();
      }
      value.views.push(view);
    }
    if (value.views.some((v) => v.id === list.last)) value.last = list.last;
    else if (list.last != null) invalid();
    result[key] = value;
  }
  return result;
}
export function hasExpertEye(
  tree: {
    paths?: {
      ranks?: { owned?: string; options?: { id: string; power?: string }[] }[];
    }[];
  } | null,
) {
  return (
    Array.isArray(tree?.paths) &&
    tree.paths.some((path) =>
      path.ranks?.some((rank) =>
        rank.options?.some(
          (option) =>
            option.id === rank.owned &&
            (option.power === "expert_eye" ||
              (!option.power && option.id === "trader.4a")),
        ),
      ),
    )
  );
}
