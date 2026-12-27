import type { CommandIn } from "./keymap";

// A point on the page, from its top left corner.
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

// Where a menu goes, by its top left corner.
export interface Position {
  left: number;
  top: number;
}

// Where a menu opened at the point goes: below the point and to its right, as far as the window
// leaves room, and otherwise above it or to its left, but never past the window's top or left edge.
export function menuPosition(point: Point, menu: Size, window: Size): Position {
  return {
    left: Math.max(0, point.x + menu.width > window.width ? point.x - menu.width : point.x),
    top: Math.max(0, point.y + menu.height > window.height ? point.y - menu.height : point.y),
  };
}

// Where something is on the page: its top left corner, and its size.
export interface Rect extends Point, Size {}

// The room there is around a point in lines: up to the ceiling, the highest the page shows the lines
// from, under bars that stay at the top and what's said under lines above, and down to what's said first
// under them from there, if anything is.
interface Room {
  ceiling: number;
  under: Rect | undefined;
}

// Where a bar over a selection of lines shows from: the point, with the room around it, where the lines
// are on the page, the top left corner of what it's placed in, and whether it's centred on the point, as
// where the pointer let go of the selection, or starts at it, as at the start of the text of the line the
// keyboard selected up to.
export interface LetGo extends Room {
  point: Point;
  area: Rect;
  origin: Point;
  centred: boolean;
}

// Where a point is that keeps its place beside what moved on the page from the one place to the
// other, as a selection does as its lines scroll.
export function movedWith(point: Point, from: Point, to: Point): Point {
  return { x: point.x + to.x - from.x, y: point.y + to.y - from.y };
}

// The room around the point clear of what's said under the lines in the area, which is where given on the
// page, from the top down, and below the ceiling. What's said under the lines beside them, side by side,
// takes none.
export function roomAround(point: Point, area: Rect, said: readonly Rect[], ceiling: number): Room {
  const at = Math.min(Math.max(point.x, area.x), area.x + area.width);
  const near = said.filter(({ x, width }) => x <= at && at <= x + width);
  const feet = near.map(({ y, height }) => y + height);

  return {
    ceiling: Math.max(ceiling, ...feet.filter((foot) => foot <= point.y)),
    under: near.find(({ y }) => y > point.y),
  };
}

// Where the bar goes, by its top left corner from the origin: above the point by the gap, or as far
// below it where it would show above the lines' area's top or the ceiling, with a margin to the area's
// left and right edges, which its shadow shows in, as far as the area leaves room for one, and never past
// the left one. Where what's said under the lines is in the way there too, level with the point, at the
// end of the room that has under them, over the end of the line, if that reaches there. A point above the
// area or below it, as where the pointer let go past the lines it selected, is taken to be at the area's
// edge.
export function barPosition(
  { point, area, origin, ceiling, under, centred }: LetGo,
  bar: Size,
  gap: number,
): Position {
  const y = Math.min(Math.max(point.y, area.y), area.y + area.height);
  const above = y - gap - bar.height;
  const below = y + gap;
  const spare = area.width - bar.width;
  const margin = Math.max(0, Math.min(8, spare / 2));

  function at(left: number, top: number): Position {
    return {
      left: Math.max(area.x + margin, Math.min(left, area.x + spare - margin)) - origin.x,
      top: top - origin.y,
    };
  }

  const start = centred ? point.x - bar.width / 2 : point.x;

  if (above >= Math.max(area.y, ceiling)) {
    return at(start, above);
  }

  return under === undefined || below + bar.height <= under.y
    ? at(start, below)
    : at(under.x + under.width - bar.width, y - bar.height / 2);
}

// Where a menu that ends at the point goes, as one opened from a button above it does: above the
// point and to its left, but never past the window's top or left edge.
export function menuEndingAt(point: Point, menu: Size): Position {
  return { left: Math.max(0, point.x - menu.width), top: Math.max(0, point.y - menu.height) };
}

// A menu's item.
export interface MenuItem {
  label: string;
  // What it says after its label, dimmed, if anything, which stays as the label's cut short.
  detail?: string | undefined;
  // A Lucide icon's name.
  icon: string;
  onPress: () => void;
  // Shown, but not pressable, as while there's nothing for it to do.
  disabled: boolean;
  // Whether it asks to be chosen again, as an action that loses work does once chosen.
  armed?: boolean;
  // Whether choosing it leaves the menu open, as for it to ask that.
  stays?: boolean;
}

// A section as a menu shows it: its items, and the index of the first of them among all the menu's.
interface ShownSection {
  items: readonly MenuItem[];
  start: number;
}

// The sections a menu shows: those that have an item.
export function sectionsShown(sections: readonly (readonly MenuItem[])[]): ShownSection[] {
  let start = 0;

  return sections.flatMap((items) => {
    const shown = { items, start };

    start += items.length;

    return items.length === 0 ? [] : [shown];
  });
}

// How a menu's item looks: dimmed while it's disabled, whatever the pointer does, in the danger
// colour while it asks to be chosen again, and else highlighted while the pointer is over it.
export function itemLook(
  hovered: boolean,
  disabled: boolean,
  armed = false,
): "plain" | "hovered" | "disabled" | "armed" {
  if (disabled) {
    return "disabled";
  }

  if (armed) {
    return "armed";
  }

  return hovered ? "hovered" : "plain";
}

// What a menu's item is called: its label, and what it says after it, if anything.
export function itemName(label: string, detail?: string): string {
  return detail === undefined ? label : `${label}, ${detail}`;
}

// How far each command moves focus through a menu's items.
const steps: Record<CommandIn<"menu">, number> = { down: 1, up: -1 };

// The index of the item of a menu of `count` items that the command moves focus to from the item at
// the index: the next for ↓, and the one before for ↑, round from the last to the first and back.
export function menuStep(command: CommandIn<"menu">, index: number, count: number): number {
  return (index + steps[command] + count) % count;
}

// Where a panel goes, by its right and bottom edges' distances from the window's, how wide it is,
// and how tall it can be.
interface PanelPlacement {
  right: number;
  bottom: number;
  width: number;
  maxHeight: number;
}

// Where a panel opened from a button goes: above the button, its right edge at the button's, or further
// right where it would go past the window's left edge, as wide as `width` where the window leaves room
// for that, and no taller than the room above the button, down from `top`, with a margin to that and to
// the window's edges, and a gap to the button.
export function panelPosition(
  button: Rect,
  window: Size,
  width: number,
  top: number,
): PanelPlacement {
  const margin = 8;
  const gap = 6;
  const wide = Math.min(width, window.width - 2 * margin);
  const right = window.width - button.x - button.width;

  return {
    right: Math.max(margin, Math.min(right, window.width - margin - wide)),
    bottom: window.height - button.y + gap,
    width: wide,
    maxHeight: Math.max(0, button.y - gap - margin - top),
  };
}
