import { el } from "./ui";
import { messageOf } from "../shared/types";

export function enableWindowResizing(
  shadow: ShadowRoot,
  layoutStatus: HTMLElement,
  isClosed: () => boolean,
  resize: (width: number, height: number) => Promise<void>,
) {
  const grip = el("div", "resize-handle resize-se window-resize-grip");
  grip.title = "Drag to resize pop-out window";
  shadow.append(grip);
  let start: { id: number; x: number; y: number; width: number; height: number } | undefined;
  let pending: { width: number; height: number } | undefined;
  let lastX = 0,
    lastY = 0;
  let resizing = false;
  const move = async (event: PointerEvent) => {
    if (!start || start.id !== event.pointerId) return;
    if (event.screenX === lastX && event.screenY === lastY) return;
    lastX = event.screenX;
    lastY = event.screenY;
    pending = {
      width: Math.max(1, Math.round(start.width + event.screenX - start.x)),
      height: Math.max(1, Math.round(start.height + event.screenY - start.y)),
    };
    if (resizing) return;
    resizing = true;
    try {
      // Native resizes are asynchronous. Apply the latest pointer position last.
      while (pending && !isClosed()) {
        const { width, height } = pending;
        pending = undefined;
        await resize(width, height);
      }
    } catch (error) {
      layoutStatus.textContent = "Could not resize window. " + messageOf(error);
    } finally {
      resizing = false;
    }
  };
  grip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    start = {
      id: event.pointerId,
      x: event.screenX,
      y: event.screenY,
      width: window.outerWidth,
      height: window.outerHeight,
    };
    lastX = start.x;
    lastY = start.y;
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", (event) => {
    if (!start || event.pointerId !== start.id) return;
    void move(event);
    grip.releasePointerCapture(event.pointerId);
  });
  grip.addEventListener("lostpointercapture", () => {
    start = undefined;
  });
}
