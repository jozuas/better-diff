import type { Keys } from "./keymap";

// Which way the key moves focus, if it's Tab: on, 1, or with Shift back, -1.
export function tabbedBy({ key, shiftKey, altKey, ctrlKey, metaKey }: Keys): 1 | -1 | undefined {
  if (key !== "Tab" || altKey || ctrlKey || metaKey) {
    return undefined;
  }

  return shiftKey ? -1 : 1;
}

// What's before what has focus, -1, or after it, 1, of those inside something it stops on, in its order,
// if there's one.
export function steppedTo<Item>(
  inside: readonly Item[],
  isStop: (item: Item) => boolean,
  focused: Item,
  by: 1 | -1,
): Item | undefined {
  const at = inside.indexOf(focused);

  return by === 1 ? inside.slice(at + 1).find(isStop) : inside.slice(0, at).findLast(isStop);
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
