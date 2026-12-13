export function canMoveItem(length: number, from: number, to: number) {
  return (
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 0 &&
    from < length &&
    to >= 0 &&
    to < length &&
    from !== to
  );
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] | undefined {
  if (!canMoveItem(items.length, from, to)) return;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
