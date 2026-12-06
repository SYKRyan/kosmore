import type { CardContext, Settings } from "./types";

// Pulsar exclusions omit Vortex, which has separate controls, and the hub.
const PULSAR_GAME =
  /^\/(?:constellation|aion|photon|horizon|umbra|parallax|nadir|kepler)(?:\/|$)/;
const VORTEX = /^\/vortex(?:\/|$)/;
const USER_PROFILE = /^\/u\/[^/]+\/?$/;
const TOME = /^\/tomes\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i;

/** Apply display exclusions without changing the user's saved feature switches. */
export function settingsForPage(
  settings: Settings,
  pathname: string,
  card?: CardContext | null,
): Settings {
  const pulsar = PULSAR_GAME.test(pathname),
    vortex = VORTEX.test(pathname),
    profile = USER_PROFILE.test(pathname),
    tome = TOME.test(pathname);
  const disableTooltip =
    (pulsar && settings.disableHoverTooltipInPulsar) ||
    (vortex && settings.disableHoverTooltipInVortex) ||
    (profile && settings.disableHoverTooltipOnUserProfiles) ||
    (tome && settings.disableHoverTooltipInTomes) ||
    (card?.variant.fullArt && settings.disableHoverTooltipOnFullArts);
  const disableOverlays =
    (pulsar && settings.disableCardOverlaysInPulsar) ||
    (vortex && settings.disableCardOverlaysInVortex) ||
    (profile && settings.disableCardOverlaysOnUserProfiles) ||
    (tome && settings.disableCardOverlaysInTomes) ||
    (card?.variant.fullArt && settings.disableCardOverlaysOnFullArts);
  if (!disableTooltip && !disableOverlays) return settings;
  return {
    ...settings,
    enabled: settings.enabled && !disableTooltip,
    cardOverlaysEnabled: settings.cardOverlaysEnabled && !disableOverlays,
  };
}
