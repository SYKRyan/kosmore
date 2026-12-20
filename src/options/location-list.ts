import { headerIcon } from "../content/icons";
import { button, el } from "../content/ui";
import type { Settings } from "../shared/types";

type Flag = { [K in keyof Settings]-?: Settings[K] extends boolean ? K : never }[keyof Settings];

type Location = {
  enabledKey: Flag;
  label: string;
  hint?: string;
  details?: HTMLElement;
  onRemove?: () => void;
};

// Membership is a projection of the original flags. Keep each location's
// other preferences intact even while it is absent from the list.
export function locationList(
  title: string,
  hint: string,
  locations: Location[],
  settings: () => Settings,
) {
  const host = el("fieldset", "settings-subgroup location-list");
  const toolbar = el("div", "section-top");
  const picker = el("select");
  picker.setAttribute("aria-label", "Add location");
  const list = el("ul", "stat-choices");
  const empty = el("p", "hint", "No locations selected.");
  toolbar.append(el("span", "hint", hint), picker);
  host.append(el("legend", "", title), toolbar, list, empty);

  const rows = locations.map(({ enabledKey, label, hint, details, onRemove }) => {
    const row = el("li", "location-row");
    const name = el("div", "location-name");
    name.append(el("strong", "", label));
    if (hint) name.append(el("span", "hint", hint));
    const remove = button(
      "",
      () => {
        settings()[enabledKey] = false;
        render();
        picker.focus({ preventScroll: true });
        host.dispatchEvent(new Event("settings-change", { bubbles: true }));
      },
      "small ghost",
    );
    remove.append(headerIcon("trash", 14), el("span", "", "Remove"));
    remove.title = "Remove " + label;
    remove.setAttribute("aria-label", "Remove " + label);
    row.append(name);
    if (details) row.append(details);
    row.append(remove);
    return { enabledKey, label, row, remove, onRemove };
  });

  function render() {
    const current = settings();
    if (
      picker.options.length &&
      rows.every(({ enabledKey, row }) => current[enabledKey] === !!row.parentElement)
    )
      return;
    const available = rows.filter(({ enabledKey }) => !current[enabledKey]);
    empty.hidden = available.length !== rows.length;
    picker.disabled = !available.length;
    const prompt = new Option(available.length ? "Add location…" : "All locations added", "");
    prompt.disabled = true;
    picker.replaceChildren(
      prompt,
      ...available.map(({ enabledKey, label }) => new Option(label, enabledKey)),
    );
    picker.value = "";
    // Only insert or remove changed rows so storage updates preserve focus.
    let previous: HTMLElement | undefined;
    for (const { enabledKey, row, onRemove } of rows) {
      if (!current[enabledKey]) {
        if (row.parentElement) onRemove?.();
        row.remove();
        continue;
      }
      if (!row.parentElement) {
        if (previous) previous.after(row);
        else list.prepend(row);
      }
      previous = row;
    }
  }
  picker.addEventListener("change", () => {
    const added = rows.find(({ enabledKey }) => enabledKey === picker.value);
    if (!added) return;
    settings()[added.enabledKey] = true;
    render();
    if (picker.disabled) added.remove.focus({ preventScroll: true });
  });
  return { host, render, keys: locations.map(({ enabledKey }) => enabledKey) };
}
