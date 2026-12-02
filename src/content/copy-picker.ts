import type { OwnedCopy } from "../shared/types";
import { cardIcon } from "./icons";
import { button, el } from "./ui";

export function newestCopies(copies: OwnedCopy[]) {
  const acquired = (copy: OwnedCopy) => {
    const time = Date.parse(copy.acquiredAt ?? "");
    return Number.isFinite(time) ? time : Number.MIN_SAFE_INTEGER;
  };
  return [...copies].sort((a, b) => acquired(b) - acquired(a));
}

function status(copy: OwnedCopy): [Parameters<typeof cardIcon>[0], string, string?] {
  if (copy.auctionId) return ["sale", "Listed", "Listed for sale"];
  if (copy.state !== "available") {
    const label = copy.state.replace(/[_-]/g, " ") || "Unknown";
    return [label.includes("escrow") ? "lock" : "unknown", label[0].toUpperCase() + label.slice(1)];
  }
  if (copy.inTrade) return ["trade", "In trade", "Offered in a trade"];
  if (copy.lockedInAlbum) return ["lock", "Locked", "Locked in an album or tome"];
  return ["check", "Available"];
}

export function availableCopy(copy: OwnedCopy) {
  return copy.state === "available" && !copy.auctionId && !copy.inTrade && !copy.lockedInAlbum;
}

function symbol(icon: Parameters<typeof cardIcon>[0], label: string, title = label) {
  const mark = el("span", "copy-symbol");
  mark.title = title;
  mark.append(cardIcon(icon), el("span", "", label));
  return mark;
}

function row(copy: OwnedCopy) {
  const id = el("small", "copy-id", copy.id.slice(copy.id.lastIndexOf("-") + 1));
  const finish = copy.variant.fullArt ? symbol("art", "Full art")
    : copy.variant.veil ? symbol("quest", "Shiny")
    : copy.finishKnown === false ? symbol("unknown", "Unknown", "Unknown finish") : symbol("card", "Standard");
  const content = el("span", "copy-row");
  if (copy.numberOne || copy.serial === 1) finish.append(el("span", "copy-first", "#1"));
  else if (copy.serial) finish.append(el("small", "copy-serial", "#" + copy.serial));
  content.append(finish, id, symbol(...status(copy)));
  return content;
}

export class CopyPicker {
  readonly element = el("div", "copy-picker");
  private trigger = button("Load owned copies", () => this.list.hidden ? this.requestOpen() : this.close(), "copy-trigger");
  private list = el("div", "copy-options");
  private copies?: OwnedCopy[];
  private selected?: OwnedCopy;
  private active = 0;
  private outsidePress = (event: PointerEvent) => {
    if (!event.composedPath().includes(this.element)) this.close();
  };

  constructor(private choose: (copy: OwnedCopy) => void, private load: () => Promise<void>) {
    this.list.id = "kosmore-copy-options";
    this.list.hidden = true;
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-label", "Owned copies");
    this.trigger.setAttribute("role", "combobox");
    this.trigger.setAttribute("aria-label", "Owned copy");
    this.trigger.setAttribute("aria-controls", this.list.id);
    this.trigger.setAttribute("aria-expanded", "false");
    this.element.append(this.trigger, this.list);
    this.trigger.addEventListener("keydown", event => {
      const last = this.list.childElementCount - 1;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (this.list.hidden) void this.requestOpen();
        else this.highlight(this.active + (event.key === "ArrowDown" ? 1 : -1));
      } else if (this.list.hidden) return;
      else if (event.key === "Home" || event.key === "End") this.highlight(event.key === "Home" ? 0 : last);
      else if (event.key === "Enter" || event.key === " ") this.pick(this.active);
      else if (event.key === "Escape") this.close();
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    this.element.addEventListener("focusout", event => {
      if (!(event.relatedTarget instanceof Node && this.element.contains(event.relatedTarget))) this.close();
    });
  }

  update(copies: OwnedCopy[] | undefined, selected: OwnedCopy | undefined) {
    if (!copies?.length) this.close();
    if (copies === this.copies && selected === this.selected) return;
    if (copies !== this.copies) this.list.replaceChildren();
    this.copies = copies;
    this.selected = selected;
    this.trigger.dataset.copyId = selected?.id ?? "";
    this.trigger.disabled = copies?.length === 0;
    const summary = selected ? row(selected) : el("span", "",
      copies === undefined ? "Load owned copies" : copies.length ? "Choose an owned copy" : "No owned copies");
    summary.id = "kosmore-selected-copy";
    this.trigger.replaceChildren(summary);
    this.trigger.setAttribute("aria-describedby", summary.id);
    for (const option of this.list.children)
      option.setAttribute("aria-selected", String(option.getAttribute("data-copy-id") === selected?.id));
    if (!this.list.hidden) this.open();
  }

  private renderOptions() {
    if (this.list.childElementCount) return;
    this.list.replaceChildren(...(this.copies ?? []).map((copy, i) => {
      const option = el("div", "copy-option");
      option.id = "kosmore-copy-" + copy.id;
      option.dataset.copyId = copy.id;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(copy.id === this.selected?.id));
      option.append(row(copy));
      option.addEventListener("mousedown", event => event.preventDefault());
      option.addEventListener("click", () => this.pick(i));
      return option;
    }));
  }

  private pick(index: number) {
    const copy = this.copies?.[index];
    if (!copy) return;
    this.close();
    this.choose(copy);
  }

  private async requestOpen() {
    if (!this.copies) {
      await this.load();
      if (!this.trigger.matches(":focus")) return;
    }
    this.open();
  }

  open() {
    if (this.element.hidden || !this.copies?.length) return;
    this.renderOptions();
    this.list.hidden = false;
    document.addEventListener("pointerdown", this.outsidePress, true);
    this.trigger.setAttribute("aria-expanded", "true");
    this.highlight(this.selected ? this.copies.indexOf(this.selected) : 0);
  }

  close() {
    if (this.list.hidden) return false;
    document.removeEventListener("pointerdown", this.outsidePress, true);
    this.list.hidden = true;
    this.trigger.setAttribute("aria-expanded", "false");
    this.trigger.removeAttribute("aria-activedescendant");
    return true;
  }

  focus() { this.trigger.focus({ preventScroll: true }); }

  private highlight(index: number) {
    this.active = Math.max(0, Math.min(index, this.list.childElementCount - 1));
    const option = this.list.children[this.active];
    if (!option) return;
    this.list.querySelector("[data-active]")?.removeAttribute("data-active");
    option.setAttribute("data-active", "");
    this.trigger.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }
}
