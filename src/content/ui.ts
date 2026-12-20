export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
export function settingInput(role: "switch" | "checkbox" = "switch") {
  const input = el("input");
  input.type = "checkbox";
  setSettingRole(input, role);
  return input;
}
export function setSettingRole(input: HTMLInputElement, role: "switch" | "checkbox") {
  input.classList.toggle("section-switch", role === "switch");
  if (role === "switch") input.setAttribute("role", role);
  else input.removeAttribute("role");
}
export function button(text: string, action: () => void, className = ""): HTMLButtonElement {
  const b = el("button", className, text);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
}
export function note(text: string, error = false) {
  return el("p", error ? "note error" : "note", text);
}
