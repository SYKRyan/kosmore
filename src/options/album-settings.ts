import type { Album, Settings } from "../shared/types";
import { hotkeyConflict, type Shortcut } from "../shared/hotkeys";
export function setAlbumShortcut(
  draft: Settings,
  account: string,
  id: string,
  shortcut: Shortcut | undefined,
) {
  const bindings = { ...draft.pinnedAlbumHotkeys[account] };
  if (shortcut) bindings[id] = shortcut;
  else delete bindings[id];
  draft.pinnedAlbumHotkeys = {
    ...draft.pinnedAlbumHotkeys,
    [account]: bindings,
  };
  if (!Object.keys(bindings).length) delete draft.pinnedAlbumHotkeys[account];
}
export function validateAlbumShortcuts(next: Settings, albums: Album[]) {
  return hotkeyConflict(
    next.hotkeys,
    next.packOpeningHotkeys,
    next.pinnedAlbumHotkeys,
    new Map(albums.map(({ id, name }) => [id, name])),
    next.hoverTooltipHotkeys,
    next.collectionViews,
    next.packHistoryHotkeys,
  );
}
export const ALBUM_ACCOUNT_SETTINGS = ["pinnedAlbums", "pinnedAlbumHotkeys"] as const;
export function changedAlbumAccounts(saved: Settings, draft: Settings) {
  const accounts = new Set([
    ...Object.keys(saved.pinnedAlbums),
    ...Object.keys(draft.pinnedAlbums),
  ]);
  return [...accounts].filter((account) =>
    ALBUM_ACCOUNT_SETTINGS.some(
      (key) => JSON.stringify(draft[key][account]) !== JSON.stringify(saved[key][account]),
    ),
  );
}
