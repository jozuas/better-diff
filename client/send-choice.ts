import type { AgentItem } from "./agent-items";
import type { CommandIn } from "./keymap";
import { sectionsShown } from "./menu";
import type { MenuItem, Position, Rect, Size } from "./menu";

// How wide the menu that threads are sent to an agent from is.
export const sendMenuWidth = 380;

type Choices = readonly Pick<MenuItem, "disabled">[];

// The indices of the items that can be chosen.
function choosable(items: Choices): number[] {
  return items.flatMap(({ disabled }, index) => (disabled ? [] : [index]));
}

// An item of the menu, by where it is among them all.
interface Row {
  at: number;
  item: MenuItem;
}

// The menu's sections that have an item, each by its first's place.
export function rowsShown(sections: readonly MenuItem[][]): { start: number; rows: Row[] }[] {
  return sectionsShown(sections).map(({ items, start }) => ({
    start,
    rows: items.map((item, index) => ({ at: start + index, item })),
  }));
}

// The item highlighted, by its place among them, and what choosing it does, where there's one.
interface Choice {
  highlighted: number | undefined;
  choose: (() => void) | undefined;
}

// What Enter chooses: the item moved to, or as the menu opens, the agent that knows what's sent, or else
// the first that can be chosen, if any can.
export function choiceOf(
  items: readonly Pick<AgentItem, "disabled" | "onPress" | "knows">[],
  moved: number | undefined,
): Choice {
  const all = choosable(items);
  const highlighted = moved ?? all.find((at) => items[at]?.knows === true) ?? all[0];

  return { highlighted, choose: items[highlighted ?? -1]?.onPress };
}

const steps: Record<CommandIn<"sendNote">, number> = { down: 1, up: -1 };

// The item the command highlights in place of the one highlighted: the next that can be chosen for ↓,
// and the one before for ↑, round from the last to the first and back.
export function nextChoice(
  items: Choices,
  highlighted: number | undefined,
  command: CommandIn<"sendNote">,
): number | undefined {
  const all = choosable(items);
  const at = all.indexOf(highlighted ?? -1) + steps[command];

  return all.at(at % all.length);
}

// The item highlighted once the pointer moves on the one at the place, in place of the one that was: that,
// where it can be chosen.
export function pointedChoice(
  items: Choices,
  highlighted: number | undefined,
  at: number,
): number | undefined {
  return items[at]?.disabled === false ? at : highlighted;
}

// Where a menu that a key opens from anywhere in the panel goes above: the panel's bottom right
// corner, over the bar there.
export function cornerOf({ x, y, width, height }: Rect): Rect {
  return { x: x + width - sendMenuWidth - 12, y: y + height - 40, width: 0, height: 0 };
}

// How far the menu stays from the window's edges, and from what it's of, and how much room it needs
// under that.
const margin = 8;
const gap = 4;
const roomy = 280;

// Where the menu goes, of what's on the page there: under it, from its left edge, so that a thread
// can be read while its note's written, or above it where there's little room under it, and more
// above, though never past the window's edges. The side doesn't follow the menu's size, so that it
// stays there as the note grows.
export function besidePosition(of: Rect, menu: Size, window: Size): Position {
  const under = of.y + of.height;
  const room = window.height - under;
  const top = room >= Math.min(roomy, of.y) ? under + gap : of.y - gap - menu.height;

  return {
    left: Math.max(margin, Math.min(of.x, window.width - margin - menu.width)),
    top: Math.max(margin, Math.min(top, window.height - margin - menu.height)),
  };
}
