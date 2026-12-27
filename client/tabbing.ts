import type { Keys } from "./keymap";

// Which way the key moves focus, if it's Tab: on, 1, or with Shift back, -1.
export function tabbedBy({ key, shiftKey, altKey, ctrlKey, metaKey }: Keys): 1 | -1 | undefined {
  if (key !== "Tab" || altKey || ctrlKey || metaKey) {
    return undefined;
  }

  return shiftKey ? -1 : 1;
}

// What Tab goes to of what's inside something, in its order, each after what it's in, of those it stops
// on: the one after what has focus, 1, or before it, -1, round from the last to the first and back, and
// where nothing inside has focus, the first, or the last.
export function tabbedTo<Item>(
  inside: readonly Item[],
  isStop: (item: Item) => boolean,
  focused: Item | null,
  by: 1 | -1,
): Item | undefined {
  const each: readonly (Item | null)[] = inside;
  const at = each.indexOf(focused);
  const passed = inside.slice(0, by === 1 ? at + 1 : Math.max(at, 0)).filter(isStop).length;
  const stops = inside.filter(isStop);

  return stops.at(by === 1 ? passed % stops.length : passed - 1);
}
