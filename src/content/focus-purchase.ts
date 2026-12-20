import type { GameClient } from "../kosmora/client";
import { pendingSession, sameSet, type FocusSession } from "./focus-session";
import { button, el } from "./ui";
import style from "./focus-planner.css?inline";

// Hold the native action before Kosmora handles it. Never construct or retry a purchase POST.
export function guardPackPurchase(
  session: FocusSession,
  client: GameClient,
  signal: AbortSignal,
  buyBox: () => HTMLElement | undefined,
  hasTemporary: () => boolean,
) {
  let reviewing = false;
  let continuing = false;
  const intercept = (event: MouseEvent | SubmitEvent) => {
    if (continuing || event.defaultPrevented || location.pathname !== "/packs" || !hasTemporary())
      return;
    const submit = event instanceof SubmitEvent;
    const control = submit
      ? event.target
      : event.target instanceof Element
        ? event.target.closest("button")
        : null;
    if (!(control instanceof HTMLFormElement || control instanceof HTMLButtonElement)) return;
    if (
      control instanceof HTMLButtonElement &&
      (control.disabled || !/^buy\b/i.test(control.textContent?.trim() ?? ""))
    )
      return;
    const box = buyBox();
    if (!box || !box.contains(control)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (reviewing) return;
    reviewing = true;
    const snapshot = () =>
      JSON.stringify([
        control instanceof HTMLButtonElement
          ? control.textContent
          : event instanceof SubmitEvent
            ? event.submitter?.textContent
            : null,
        ...[...box.querySelectorAll("input,select")].map(
          (node) => (node as HTMLInputElement).value,
        ),
      ]);
    const original = snapshot();
    const valid = () =>
      !signal.aborted &&
      location.pathname === "/packs" &&
      control.isConnected &&
      buyBox() === box &&
      !control.matches(":disabled") &&
      original === snapshot();
    const review = async () => {
      const pending = await pendingSession(session.account);
      if (!valid()) return;
      if (pending?.expected.length) {
        const current = await session.current(signal);
        if (!valid()) return;
        if (sameSet(current, pending.expected)) {
          const families = await client.families(signal).catch(() => []);
          const names = current.map((id) => families.find((f) => f.id === id)?.name ?? id);
          if (!valid() || !(await confirmPurchase(names, signal, pending.rarity)) || !valid())
            return;
          const latest = await pendingSession(session.account);
          if (latest?.token !== pending.token || !sameSet(current, await session.current(signal)))
            return;
        }
      }
      if (!valid()) return;
      continuing = true;
      try {
        if (control instanceof HTMLButtonElement) control.click();
        else control.requestSubmit(submit ? (event.submitter ?? undefined) : undefined);
      } finally {
        continuing = false;
      }
    };
    void review()
      .catch(() => {
        if (valid()) return confirmPurchase([], signal);
      })
      .finally(() => {
        reviewing = false;
      });
  };
  window.addEventListener("click", intercept, { capture: true, signal });
  window.addEventListener("submit", intercept, { capture: true, signal });
}

function confirmPurchase(names: string[], signal: AbortSignal, rarity?: string) {
  return new Promise<boolean>((resolve) => {
    const host = el("div");
    host.dataset.kosmoreFocus = "purchase";
    const root = host.attachShadow({ mode: "open" });
    const dialog = el("dialog", "purchase");
    const heading = names.length
      ? "Buy packs with Fusion focuses?"
      : "Couldn’t verify your focuses";
    dialog.setAttribute("aria-label", heading);
    dialog.append(
      el("h3", "", heading),
      el(
        "p",
        "",
        names.length
          ? "These families are still selected for " +
              (rarity ? rarity + " Fusion" : "a specific Fusion rarity") +
              ". Buy packs with these focuses?"
          : "No purchase was submitted. Review your focuses and try again.",
      ),
    );
    if (names.length) {
      const list = el("ul");
      list.append(...names.map((name) => el("li", "", name)));
      dialog.append(list);
    }
    const controls = el("div", "restore-actions");
    const cancel = button("Back to Packs", () => dialog.close());
    cancel.autofocus = true;
    controls.append(cancel);
    if (names.length)
      controls.append(button("Continue", () => dialog.close("continue"), "primary"));
    dialog.append(controls);
    root.append(el("style", "", style), dialog);
    document.body.append(host);
    const dismiss = () => dialog.close();
    signal.addEventListener("abort", dismiss, { once: true });
    dialog.onclose = () => {
      signal.removeEventListener("abort", dismiss);
      host.remove();
      resolve(dialog.returnValue === "continue");
    };
    dialog.showModal();
  });
}
