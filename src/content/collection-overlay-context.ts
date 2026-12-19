import type { Account, Settings } from "../shared/types";
import { accountViews } from "../shared/collection-views";

// Both content-script entry points run in the extension's isolated world.
// Keep selection local to this document, including across SPA navigation.
const context = globalThis as typeof globalThis & {
  kosmoreCollectionSelection?: { account: string; id: string };
  pendingCollectionIdentity?: Promise<Account>;
  observeCollectionIdentity?: (check: Promise<Account>) => void;
};
// Collection Views can start its isolated-world /me check before content.js loads.
export function shareCollectionIdentity(check?: Promise<Account>) {
  context.pendingCollectionIdentity = check;
  if (check) context.observeCollectionIdentity?.(check);
}
export function listenForCollectionIdentity(observe: (check: Promise<Account>) => void) {
  context.observeCollectionIdentity = observe;
  if (context.pendingCollectionIdentity) observe(context.pendingCollectionIdentity);
}
export const selectionChanged = "kosmore:collection-selection-changed";
export function publishCollectionSelection(account: string, id: string | null) {
  const previous = context.kosmoreCollectionSelection;
  if (id && account) {
    if (previous?.account === account && previous.id === id) return;
    context.kosmoreCollectionSelection = { account, id };
  } else {
    if (!previous) return;
    delete context.kosmoreCollectionSelection;
  }
  window.dispatchEvent(new Event(selectionChanged));
}
function selectedView(global: Settings) {
  const active = context.kosmoreCollectionSelection;
  if (!active || !global.collectionViewsEnabled || !/^\/collection\/?$/.test(location.pathname))
    return;
  const view = accountViews(global.collectionViews, active.account).views.find(
    (v) => v.enabled && v.id === active.id,
  );
  if (view) return { account: active.account, view };
}
export function tooltipLayoutTarget(global: Settings) {
  const selected = selectedView(global);
  if (selected?.view.tooltip?.enabled) return { account: selected.account, id: selected.view.id };
}
export function settingsWithViewOverrides(global: Settings): Settings {
  const view = selectedView(global)?.view;
  if (!view?.overlays?.enabled && !view?.tooltip?.enabled) return global;
  return {
    ...global,
    ...(view.overlays?.enabled && {
      overlayLayout: undefined,
      overlayClickMode: undefined,
      allowOverlayCancel: undefined,
      allowOverlayCancelAndRelist: undefined,
      ...view.overlays.settings,
    }),
    ...(view.tooltip?.enabled && view.tooltip.settings),
  };
}
