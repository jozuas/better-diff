// What's on the page, or was, by what it's in.
export interface Contained {
  readonly parentElement: Contained | null;
}

const onward = new WeakMap<Contained, () => void>();

// Has focus that goes from the page with the element, or with something in it, move on as `move` moves
// it.
export function movesOnWith(element: Contained, move: () => void): void {
  onward.set(element, move);
}

// Moves focus on from the element, which had it as it went from the page, as the innermost of what it
// was in that moves it anywhere has it move, `focused` telling what has it. Whether any did.
export function moveOnFrom(element: Contained | null, focused: () => Contained | null): boolean {
  const before = focused();

  for (let gone = element; gone !== null; gone = gone.parentElement) {
    onward.get(gone)?.();

    if (focused() !== before) {
      return true;
    }
  }

  return false;
}
