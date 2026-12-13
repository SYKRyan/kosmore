import type { CardContext, Settings } from "../shared/types";
import type { CardOverlays } from "./card-overlays";
import type { Popup } from "./popup";
export function tooltipSignals(
  overlays: CardOverlays,
  active: () => Popup | undefined,
  preferences: () => Settings,
) {
  let headerSignalRequest = 0;
  let headerSignalsAbort: AbortController | undefined;
  return function loadHeaderSignals(view: Popup, context: CardContext, signal: AbortSignal) {
    headerSignalsAbort?.abort();
    headerSignalsAbort = new AbortController();
    const demand = AbortSignal.any([signal, headerSignalsAbort.signal]);
    const request = ++headerSignalRequest,
      requestedSettings = preferences();
    view.setSignals();
    const receive = (signals: import("./card-signals").CardSignals) => {
      if (
        !signal.aborted &&
        active() === view &&
        preferences() === requestedSettings &&
        request === headerSignalRequest
      )
        view.setSignals(signals);
    };
    void overlays
      .signals(context, requestedSettings, receive, demand)
      .then(receive)
      .catch(() => {});
  };
}
