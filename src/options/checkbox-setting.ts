import { el, settingInput } from "../content/ui";

export function appendCheckboxSetting(
  host: HTMLElement,
  id: string,
  label: string,
  hint: string,
  update: (checked: boolean) => void,
  role: "checkbox" | "switch" = "switch",
  divider = true,
) {
  const row = el("div", "row"),
    input = settingInput(role),
    text = el("label", "label settings-toggle", label);
  input.id = id;
  text.prepend(input);
  row.append(text);
  if (hint) row.append(el("span", "hint", hint));
  input.addEventListener("change", () => update(input.checked));
  if (divider) host.append(el("div", "rule"));
  host.append(row);
  return input;
}
