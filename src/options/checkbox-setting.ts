import { el } from "../content/ui";

export function appendCheckboxSetting(
  host: HTMLElement,
  id: string,
  label: string,
  hint: string,
  update: (checked: boolean) => void,
  role: "checkbox" | "switch" = "checkbox",
  divider = true,
) {
  const row = el("div", "row"),
    input = el("input", role === "switch" ? "section-switch" : ""),
    text = el("label", "label settings-toggle", label);
  input.type = "checkbox";
  input.id = id;
  if (role === "switch") input.setAttribute("role", role);
  text.prepend(input);
  row.append(text);
  if (hint) row.append(el("span", "hint", hint));
  input.addEventListener("change", () => update(input.checked));
  if (divider) host.append(el("div", "rule"));
  host.append(row);
  return input;
}
