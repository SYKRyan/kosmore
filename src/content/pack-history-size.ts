import { request } from "../shared/messages";
import { keyboardResize, resizedBounds } from "../shared/popup-layout";
import { el } from "./ui";

const limits = { minHeight: 180, minWidth: 160 };

export class PackHistorySize {
  readonly handle = el("div", "kmh-resize");
  private drag?: { id: number; y: number; rect: DOMRect };
  private height = 0;

  constructor(private panel: HTMLElement) {
    const handle = this.handle;
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "horizontal");
    handle.ariaLabel = "Resize Pack History";
    handle.title = "Drag to resize Pack History";
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      event.stopPropagation();
      this.drag = { id: event.pointerId, y: event.clientY, rect: panel.getBoundingClientRect() };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (this.drag?.id === event.pointerId)
        this.apply(this.resized(this.drag.rect, event.clientY - this.drag.y));
    });
    handle.addEventListener("lostpointercapture", (event) => {
      if (this.drag?.id !== event.pointerId) return;
      this.drag = undefined;
      this.save(this.height);
    });
    handle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      const bounds = keyboardResize(event, panel, "n", 1, limits);
      if (bounds) this.save(bounds.height);
    });
    new ResizeObserver(() => {
      handle.ariaValueNow = String(panel.offsetHeight);
      handle.ariaValueMin = String(Math.min(limits.minHeight, panel.offsetHeight));
      handle.ariaValueMax = String(Math.min(1600, innerHeight - 24));
      handle.ariaValueText = panel.offsetHeight + " pixels";
    }).observe(panel);
  }

  private resized(rect: DOMRect, dy: number) {
    return resizedBounds(rect, "n", 0, dy, { width: innerWidth, height: innerHeight }, limits)
      .height;
  }

  adjust(delta: number) {
    this.save(delta ? this.resized(this.panel.getBoundingClientRect(), -delta) : 0);
  }

  apply(height: number) {
    this.height = Math.round(height);
    this.panel.style.height = this.height ? this.height + "px" : "";
    this.panel.toggleAttribute("data-sized", !!this.height);
  }

  private save(height: number) {
    this.apply(height);
    void request({ op: "setPackHistoryHeight", height: this.height }).catch(() => {
      this.handle.title = "Could not save the Pack History height.";
    });
  }
}
