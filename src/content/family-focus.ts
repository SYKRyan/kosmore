import { cardIcon, tooltipIcon } from "./icons";
import { button, el } from "./ui";
import { sameSet } from "./focus-session";
import { request } from "../shared/messages";
import { messageOf } from "../shared/types";

export function familyFocus(
  trigger: HTMLButtonElement,
  defaults: string[],
  chase: (() => Promise<string[]>) | undefined,
  names: Promise<Map<string, string>>,
  temporary: () => boolean,
  apply: (useChases: boolean, ids: string[]) => Promise<string[]>,
) {
  const row = el("section");
  row.dataset.kosmoreFocusRow = "families";
  row.dataset.kosmoreFocus = "families";
  const header = el("div", "km-focus-head");
  const settings = button(
    "",
    () => {
      void request({ op: "openOptions", section: "focus-tools" }).catch(
        (e) => (status.textContent = messageOf(e)),
      );
    },
    "km-focus-settings",
  );
  settings.title = settings.ariaLabel = "Manage pack focuses and chase cards";
  settings.append(tooltipIcon("settings", 19));
  header.append(el("h2", "", "KosMore"), settings, trigger);
  // Share Kosmora's Focus list layout even when there are no active families.
  const grid = el("div", "ft-list km-focus-grid");
  const status = el("div");
  status.setAttribute("role", "status");
  row.append(
    header,
    el(
      "p",
      "",
      "Apply your saved pack focuses or the families that cover your chase cards. Use Focus Recommendations to choose families for a quest goal.",
    ),
    grid,
    status,
  );
  let active: string[] | undefined,
    busy = false;
  function panel(useChases: boolean) {
    const tile = el("div", "km-focus-set"),
      heading = el("h3");
    const title = useChases ? "Chase Focuses" : "Pack Focuses";
    const badge = el("span", "", "Applied");
    badge.prepend(cardIcon("check", 13));
    heading.append(cardIcon(useChases ? "chase" : "pack", 20), title, badge);
    const list = el("ul");
    let ids: string[] = [];
    const action = button("Apply " + title, async () => {
      if (busy || !ids.length) return;
      busy = true;
      update();
      status.textContent = "Verifying focuses…";
      try {
        active = await apply(useChases, ids);
        status.textContent =
          (useChases ? "Chase" : "Pack") +
          " focuses set · " +
          ids.map((id) => labels.get(id) ?? id).join(", ");
      } catch (e) {
        status.textContent = messageOf(e);
      } finally {
        busy = false;
        update();
      }
    });
    tile.append(heading, list, action);
    grid.append(tile);
    function refresh() {
      const selected = !!ids.length && !!active && sameSet(active, ids);
      badge.hidden = !selected;
      tile.classList.toggle("km-applied", selected);
      action.disabled = busy || !ids.length || (selected && !temporary());
    }
    const hint = (text: string) => list.replaceChildren(el("li", "km-focus-hint", text));
    let labels = new Map<string, string>();
    const resolve = async () => {
      if (useChases && !chase)
        return hint("Enable Chase tools and save an active chase in Settings.");
      if (!useChases && !defaults.length) return hint("Save pack focuses in Settings.");
      hint("Loading families…");
      const [target, families] = await Promise.all([useChases ? chase!() : defaults, names]);
      ids = target;
      labels = families;
      list.replaceChildren(...ids.map((id) => el("li", "", labels.get(id) ?? id)));
      refresh();
    };
    void resolve().catch((e) => hint(messageOf(e)));
    return refresh;
  }
  const pack = panel(false),
    chases = panel(true);
  function update() {
    trigger.disabled = busy;
    pack();
    chases();
  }
  update();
  return {
    row,
    update,
    setActive(ids?: string[]) {
      active = ids;
      update();
    },
  };
}
