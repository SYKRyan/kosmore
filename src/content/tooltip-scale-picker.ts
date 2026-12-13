import { tooltipIcon } from "./icons";
import { button, el } from "./ui";
import { messageOf } from "../shared/types";

export function tooltipScalePicker(initial: number, save: (percent: number) => Promise<void>) {
  const host = el("div", "scale-control");
  const trigger = button(
    "",
    () => (panel.matches(":popover-open") ? close(true) : open()),
    "scale-button",
  );
  trigger.title = "Adjust tooltip scale";
  trigger.setAttribute("aria-label", trigger.title);
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "tooltip-scale-panel");
  trigger.append(tooltipIcon("zoom-in"));

  const panel = el("div", "scale-panel");
  panel.id = "tooltip-scale-panel";
  panel.popover = "manual";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Tooltip scale");
  const slider = el("input"),
    number = el("input");
  slider.type = "range";
  number.type = "number";
  number.required = true;
  for (const input of [slider, number]) {
    input.min = "20";
    input.max = "200";
    input.step = "1";
    input.setAttribute("aria-label", "Tooltip scale percentage");
  }
  const error = el("small", "scale-error");
  error.setAttribute("role", "alert");
  panel.append(el("strong", "", "Tooltip scale"), slider, number, el("span", "", "%"), error);
  host.append(trigger);

  let saved = initial,
    revision = 0;
  let outside: AbortController | undefined;
  function position() {
    if (!panel.matches(":popover-open")) return;
    const anchor = trigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0,
      top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? innerWidth),
      bottom = top + (viewport?.height ?? innerHeight);
    panel.style.left =
      Math.max(left + 4, Math.min(anchor.left, right - panel.offsetWidth - 4)) + "px";
    const above = anchor.top - panel.offsetHeight - 4;
    panel.style.top =
      Math.max(
        top + 4,
        above >= top + 4 ? above : Math.min(anchor.bottom + 4, bottom - panel.offsetHeight - 4),
      ) + "px";
  }
  function sync(percent: number) {
    slider.value = number.value = String(percent);
    slider.setAttribute("aria-valuetext", percent + "%");
  }
  function open() {
    sync(saved);
    error.textContent = "";
    panel.showPopover();
    position();
    trigger.setAttribute("aria-expanded", "true");
    slider.focus({ preventScroll: true });
    outside = new AbortController();
    document.addEventListener(
      "click",
      (event) => {
        const path = event.composedPath();
        if (!path.includes(host) && !path.includes(panel)) close();
      },
      { capture: true, signal: outside.signal },
    );
  }
  function close(focus = false) {
    if (!panel.matches(":popover-open")) return false;
    outside?.abort();
    panel.hidePopover();
    trigger.setAttribute("aria-expanded", "false");
    if (focus) trigger.focus({ preventScroll: true });
    return true;
  }
  async function commit(input: HTMLInputElement) {
    if (!input.validity.valid) {
      sync(saved);
      return;
    }
    const percent = input.valueAsNumber;
    sync(percent);
    const write = ++revision;
    error.textContent = "";
    try {
      await save(percent);
    } catch (cause) {
      if (write === revision) {
        sync(saved);
        error.textContent = "Could not save scale. " + messageOf(cause);
      }
    }
  }
  slider.oninput = () => sync(slider.valueAsNumber);
  number.oninput = () => {
    if (number.validity.valid) {
      slider.value = number.value;
      slider.setAttribute("aria-valuetext", number.value + "%");
    }
  };
  for (const input of [slider, number]) input.onchange = () => void commit(input);
  number.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (number.reportValidity()) slider.focus({ preventScroll: true });
    }
  };
  for (const area of [host, panel])
    area.addEventListener("focusout", (event) => {
      if (
        event.relatedTarget instanceof Node &&
        !host.contains(event.relatedTarget) &&
        !panel.contains(event.relatedTarget)
      )
        close();
    });
  return {
    host,
    panel,
    close,
    position,
    setPercent(percent: number) {
      if (percent !== saved) sync(percent);
      saved = percent;
    },
  };
}
