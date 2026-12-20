import type { Settings } from "./types";
import { chaseKey, gates, parents, type Gate } from "./focus";
import { placementKeys } from "./card-layout";
import type { ViewOverlaySettings } from "./collection-overlay-settings";

export function resolveFeatures(
  next: Settings,
  input: Settings,
  local?: Settings,
  approved: string[] = [],
) {
  const repairs: { id: string; label: string }[] = [];
  function offer(id: string, label: string) {
    repairs.push({ id, label });
    return approved.includes(id);
  }
  if (local?.fusionSettingsEnabled === false) next.fusionSettingsEnabled = false;
  if (local?.packOpeningsEnabled === false) next.packOpeningsEnabled = false;
  const changes: string[] = [];
  function overlays(
    name: string,
    s: ViewOverlaySettings,
    source: ViewOverlaySettings,
    previous?: ViewOverlaySettings,
    active = true,
    scope = name,
  ) {
    if (previous)
      for (const k of placementKeys)
        if (source[k] === undefined && previous[k] !== undefined)
          Object.assign(s, { [k]: structuredClone(previous[k]) });
    if (!active) return;
    const sellers = ["allowOverlayCancel", "allowOverlayCancelAndRelist"] as const;
    const placed = () =>
      s.overlayLayout
        ? Object.values(s.overlayLayout.corners).flat().includes("forSale")
        : s.showOnSaleOverlay;
    const previouslyActive =
      previous?.cardOverlaysEnabled &&
      previous.overlayClickMode === "contextual" &&
      (previous.overlayLayout
        ? Object.values(previous.overlayLayout.corners).flat().includes("forSale")
        : previous.showOnSaleOverlay);
    if (
      previous?.cardOverlaysEnabled === false &&
      (source.overlayLayout || source.overlayClickMode || sellers.some((k) => source[k]))
    )
      s.cardOverlaysEnabled = false;
    if (
      !s.cardOverlaysEnabled &&
      (source.overlayLayout || source.overlayClickMode === "contextual")
    ) {
      if (
        offer(
          scope + "/master",
          name + " · Enable card overlays to use the imported layout or menus",
        )
      )
        s.cardOverlaysEnabled = true;
      else
        changes.push(
          name + ": layout and menu choices are inactive while card overlays are disabled.",
        );
    }
    let seller = false;
    for (const key of sellers) {
      if (!source[key]) continue;
      const label = key === "allowOverlayCancel" ? "Cancel auction" : "Cancel & relist";
      const conflict =
        previous?.[key] === false ||
        !s.cardOverlaysEnabled ||
        s.overlayClickMode === "direct" ||
        (source.overlayLayout && !placed());
      if (
        conflict &&
        !offer(
          scope + "/" + key,
          name +
            " · Enable " +
            label +
            " together with card overlays, For Sale and Menu + card back",
        )
      ) {
        s[key] = false;
        changes.push(name + ": " + label + " stays off because an explicit preference conflicts.");
        continue;
      }
      seller = true;
      if (!s.cardOverlaysEnabled) {
        s.cardOverlaysEnabled = true;
        changes.push(name + ": enable card overlays for " + label + ".");
      }
      if (s.overlayClickMode !== "contextual") {
        s.overlayClickMode = "contextual";
        changes.push(name + ": enable Menu + card back for " + label + ".");
      }
      if (!placed()) {
        if (s.overlayLayout) s.overlayLayout.corners.topLeft.unshift("forSale");
        else s.showOnSaleOverlay = true;
        changes.push(name + ": show For Sale at top left for " + label + ".");
      }
    }
    // A newly restored parent must not arm an omitted, dormant seller permission.
    if (
      s.cardOverlaysEnabled &&
      s.overlayClickMode === "contextual" &&
      placed() &&
      !previouslyActive
    )
      for (const key of sellers)
        if (source[key] === undefined && s[key]) {
          s[key] = false;
          changes.push(name + ": an unselected seller permission stays off.");
        }
    if (source.overlayLayout)
      changes.push(
        name + ": load only the signals required by the imported badge layout and existing rules.",
      );
    if (seller && s.overlayClickMode === "contextual")
      changes.push(
        name +
          ": " +
          [
            s.allowOverlayCancel ? "Cancel auction" : "",
            s.allowOverlayCancelAndRelist ? "Cancel & relist" : "",
          ]
            .filter(Boolean)
            .join(", ") +
          " require confirmation for each listing.",
      );
  }
  overlays("Card Overlays", next, input, local);
  for (const [key, list] of Object.entries(input.collectionViews ?? {})) {
    for (const view of list.views) {
      const dest = next.collectionViews[key].views.find((v) => v.id === view.id);
      const old = local?.collectionViews[key]?.views.find((v) => v.id === view.id);
      if (dest?.overlays && view.overlays)
        overlays(
          key + " / " + view.name,
          dest.overlays.settings,
          view.overlays.settings,
          old?.overlays?.settings,
          view.enabled && view.overlays.enabled,
          key + "/" + view.id,
        );
    }
  }
  if (input.focusAccounts) {
    next.focusAccounts = structuredClone(local?.focusAccounts ?? {});
    for (const [key, incoming] of Object.entries(input.focusAccounts)) {
      const old = local?.focusAccounts?.[key];
      const f = (next.focusAccounts[key] = { ...incoming, ...old });
      if (incoming.chases) {
        const known = new Set(old?.chases?.map(chaseKey));
        f.chases = [
          ...(old?.chases ?? []),
          ...incoming.chases.filter((c) => !known.has(chaseKey(c))),
        ];
      }
      for (const gate of Object.keys(gates) as Gate[]) {
        if (!incoming[gate]) continue;
        const master = gate === "enabled" ? "fusionSettingsEnabled" : "packOpeningsEnabled";
        const section = gate === "enabled" ? "Fusion" : "Pack Openings";
        const required: Gate[] = [];
        let k: Gate | undefined = gate;
        while (k && f[k] !== false && incoming[k] !== false) {
          required.push(k);
          k = parents[k];
        }
        if (
          (k || !next[master]) &&
          offer(
            key + "/" + gate,
            key + " · Enable " + gates[gate] + " together with required " + section + " options",
          )
        ) {
          if (!next[master]) {
            next[master] = true;
            changes.push("Enable " + section + " for " + key + ".");
          }
          while (k) {
            required.push(k);
            k = parents[k];
          }
        }
        if (k || !next[master]) {
          f[gate] = false;
          changes.push(
            key +
              ": " +
              gates[gate] +
              " stays off because " +
              (k ? gates[k] : section) +
              " is off.",
          );
          continue;
        }
        for (const dep of required.reverse()) {
          if (!f[dep]) changes.push(key + ": enable " + gates[dep] + " for " + gates[gate] + ".");
          f[dep] = true;
        }
        if (!old?.[gate]) changes.push(key + ": enable " + gates[gate] + ".");
      }
    }
  }
  return { changes, repairs };
}
