import { button, el } from "../content/ui";

// Keep partially typed numbers out of the shared draft. A change to a different
// setting must never commit an unfinished or invalid field.
export function numberSetting(
  input: HTMLInputElement,
  apply: (value: number) => void,
  validate: (value: number) => string | undefined = (value) =>
    Number.isInteger(value) && value >= Number(input.min) && value <= Number(input.max)
      ? undefined
      : `Enter a whole number from ${input.min} to ${input.max}.`,
) {
  let original: string | undefined;
  const clear = () => {
    delete input.dataset.editing;
    delete input.dataset.latest;
    input.removeAttribute("aria-invalid");
    input.setCustomValidity("");
    original = undefined;
    updateSaveState();
  };
  input.addEventListener("focus", () => {
    original ??= input.value;
  });
  input.addEventListener("input", () => {
    if (original === input.value && !input.validity.badInput) {
      clear();
      original = input.value;
      return;
    }
    input.dataset.editing = "";
    input.removeAttribute("aria-invalid");
    input.setCustomValidity("");
    updateSaveState();
  });
  function commit() {
    if (input.dataset.editing === undefined) {
      original = document.activeElement === input ? input.value : undefined;
      return;
    }
    const problem = validate(input.valueAsNumber);
    if (problem) {
      input.dataset.editing = problem;
      input.setAttribute("aria-invalid", "true");
      input.setCustomValidity(problem);
      updateSaveState();
      return;
    }
    apply(input.valueAsNumber);
    clear();
    if (document.activeElement === input) original = input.value;
    input.dispatchEvent(new Event("settings-change", { bubbles: true }));
  }
  input.addEventListener("blur", commit);
  function revert() {
    if (original === undefined) return;
    input.value = input.dataset.latest ?? original;
    clear();
    if (document.activeElement === input) original = input.value;
  }
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape" && original !== undefined) {
      event.preventDefault();
      revert();
    }
  });
  return revert;
}

export function renderNumber(input: HTMLInputElement, value: number) {
  if (input.dataset.editing !== undefined) input.dataset.latest = String(value);
  else if (input.value !== String(value)) input.value = String(value);
}

export const pendingWrites = new Set<HTMLElement>();
export const failures = new Map<HTMLElement, { message: string; retry: () => void }>();
const indicator = el("div", "settings-progress");
const message = el("span");
message.setAttribute("role", "status");
const retry = button("Retry", () => failures.values().next().value?.retry(), "ghost small");
const revert = button(
  "Revert",
  () => {
    const invalid = document.querySelector<HTMLInputElement>(
      "input[data-editing][aria-invalid=true]",
    );
    invalid?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  },
  "ghost small",
);
indicator.append(message, retry, revert);
indicator.hidden = true;
document.body.append(indicator);
export function hasPendingEdits() {
  return failures.size > 0 || !!document.querySelector("input[data-editing]");
}
export function updateSaveState() {
  const invalid = document.querySelector<HTMLInputElement>(
    "input[data-editing][aria-invalid=true]",
  );
  const failure = failures.values().next().value;
  const editing = hasPendingEdits();
  indicator.hidden = !editing && !pendingWrites.size;
  indicator.classList.toggle("pending", editing);
  retry.hidden = !failure;
  revert.hidden = !!failure || !invalid;
  const label = invalid?.getAttribute("aria-label") ?? invalid?.labels?.[0]?.textContent?.trim();
  const text = failure
    ? "Unsaved changes · " + failure.message
    : invalid
      ? "Unsaved changes · " + (label ? label + " · " : "") + invalid.dataset.editing
      : editing
        ? "Unsaved changes · Enter or leave the field to save"
        : "Saving…";
  if (message.textContent !== text) message.textContent = text;
  document.dispatchEvent(new Event("settings-progress"));
}
window.addEventListener("beforeunload", (event) => {
  if (hasPendingEdits() || pendingWrites.size) event.preventDefault();
});
