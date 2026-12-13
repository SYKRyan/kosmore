import { button } from "../content/ui";
import { canMoveItem, moveItem } from "../shared/list-order";

type Direction = "up" | "down";

export function reorderButtons<T>(
  items: readonly T[],
  index: number,
  onMove: (next: T[], direction: Direction, destination: number) => void,
  label?: string | ((direction: Direction) => string),
) {
  return (["up", "down"] as const).map((direction) => {
    const destination = index + (direction === "up" ? -1 : 1);
    const action = "Move " + direction;
    const name =
      typeof label === "function" ? label(direction) : label ? action + " " + label : action;
    const glyph = direction === "up" ? "↑" : "↓";
    const control = button(
      label === undefined ? action : glyph,
      () => {
        const next = moveItem(items, index, destination);
        if (next) onMove(next, direction, destination);
      },
      label === undefined ? "" : "small ghost",
    );
    control.disabled = !canMoveItem(items.length, index, destination);
    control.dataset.move = direction;
    control.setAttribute("aria-label", name);
    return control;
  });
}
