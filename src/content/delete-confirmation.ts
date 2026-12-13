import { button, el } from "./ui";

export function deleteButton(
  kind: "View" | "Policy" | "Rule" | "Function",
  name: string,
  remove: () => void,
) {
  const trigger = button(
    "Delete",
    () => {
      const dialog = el("dialog", "kmv-dialog kmv-confirm-dialog");
      const question = `Delete ${kind.toLowerCase()} “${name}”?`;
      dialog.setAttribute("role", "alertdialog");
      dialog.setAttribute("aria-label", question);
      const cancel = button("Cancel", () => dialog.close());
      cancel.autofocus = true;
      const confirm = button("Delete", () => dialog.close("delete"), "kmv-confirm-delete");
      const actions = el("div", "kmv-actions kmv-editor-footer");
      actions.append(cancel, confirm);
      dialog.append(el("h2", "", question), actions);
      // Keep the prompt with its editor if Settings or Collection closes it.
      trigger.closest(".kmv-dialog")!.append(dialog);
      dialog.addEventListener(
        "close",
        () => {
          const confirmed = dialog.isConnected && dialog.returnValue === "delete";
          dialog.remove();
          if (confirmed) remove();
        },
        { once: true },
      );
      dialog.showModal();
    },
    "kmv-delete",
  );
  return trigger;
}
