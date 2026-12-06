import {
  accountViews,
  readCollections,
  type CollectionView,
  type ViewList,
} from "./collection-views";
import type { Settings } from "./types";
import { hotkeyConflict } from "./hotkeys";

export function viewConflict(s: Settings) {
  return hotkeyConflict(
    s.hotkeys,
    s.packOpeningHotkeys,
    s.pinnedAlbumHotkeys,
    undefined,
    s.hoverTooltipHotkeys,
    s.collectionViews,
  );
}
export function sameView(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
// A selection in another tab can change while an editor is open. Only replace
// fields edited here and reject concurrent edits to the same saved view.
export function mergeViews(
  base: ViewList,
  edited: ViewList,
  current: ViewList,
): ViewList {
  const byId = (views: CollectionView[]) =>
    new Map(views.map((v) => [v.id, v]));
  const before = byId(base.views),
    desired = byId(edited.views),
    live = byId(current.views);
  for (const id of new Set([...before.keys(), ...desired.keys()])) {
    const old = before.get(id),
      next = desired.get(id);
    if (sameView(old, next)) continue;
    if (!sameView(live.get(id), old) && !sameView(live.get(id), next))
      throw new Error(
        "This view changed in another tab. Reopen the editor to use the latest version.",
      );
    if (next) live.set(id, next);
    else live.delete(id);
  }
  const ids = (v: ViewList) => v.views.map((x) => x.id);
  const order = sameView(ids(base), ids(edited)) ? ids(current) : ids(edited);
  const views = [...new Set([...order, ...live.keys()])].flatMap((id) =>
    live.has(id) ? [live.get(id)!] : [],
  );
  const last = base.last === edited.last ? current.last : edited.last;
  return { views, last: views.some((v) => v.id === last) ? last : null };
}
export type ViewChange =
  { pin: boolean } | { account: string; base: ViewList; edited: ViewList };
export function applyViewChange(settings: Settings, change: ViewChange) {
  if (!settings.collectionViewsEnabled)
    throw new Error("Collection Views is off.");
  if ("pin" in change) {
    if (typeof change.pin !== "boolean")
      throw new Error("Invalid pin setting.");
    settings.collectionViewsPinned = change.pin;
    return;
  }
  const key = change.account;
  const base = readCollections({ [key]: change.base }, true)[key];
  const edited = readCollections({ [key]: change.edited }, true)[key];
  const list = mergeViews(
    base,
    edited,
    accountViews(settings.collectionViews, key),
  );
  settings.collectionViews = { ...settings.collectionViews, [key]: list };
  const conflict = viewConflict(settings);
  if (conflict) throw new Error(conflict);
}
export async function saveViewChange(change: ViewChange) {
  const response = await chrome.runtime.sendMessage({
    op: "collectionViewChange",
    change,
  });
  if (!response?.ok)
    throw new Error(response?.error ?? "Could not save the Collection View.");
}
