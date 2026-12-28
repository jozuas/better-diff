import type { BarAt, HunkEnd } from "./focus";
import type { OpenFile } from "./groups";

// The index, in place of a file's, of what's over the view's diffs, whose parts are by their own.
export const overDiffs = -1;

// What keys move focus to.
export interface Focusable {
  focus: () => void;
}

// A comment, a thread or a reply a diff shows, which scrolls to show it, with its line, as it takes
// focus, or the box one's edited in.
export interface ShownComment extends Focusable {
  // Scrolls to show it so, leaving focus where it is.
  show?: () => void;
  // Moves focus to it as once it's written, scrolling no further than to show it.
  back?: () => void;
}

// A bar of a diff the view shows, or a part of what's over its diffs, by its element that has focus.
export interface Stop extends Focusable {
  // The file whose diff it's in: none of a part of what's over them all, as a pull request's overview.
  file?: OpenFile;
  at: BarAt;
  // Scrolls the view to show the bar's hunk, or file, from its start.
  show: () => void;
  // Moves focus to it where it's in sight, without scrolling the view, and says whether it is.
  focusInSight: () => boolean;
  // A hunk's bar's: selects the hunk's first line, or its last, and shows it.
  enter?: (end: HunkEnd) => void;
  // A file's bar's, once its diff shows without hunks, as a binary file's does: focus moves on to it
  // once an action is done, as it does to a hunk's bar.
  bare?: boolean;
  // A file's bar's, while its view shows only that of the file, as it's marked as reviewed: shows its diff.
  unfold?: (() => void) | undefined;
}

// How the place compares with the other in the view's order: below 0 before it, above 0 after it.
export function compared([file, bar]: BarAt, [otherFile, otherBar]: BarAt): number {
  return file - otherFile || bar - otherBar;
}

export function inOrder(stops: Iterable<Stop>): Stop[] {
  return [...stops].toSorted((stop, other) => compared(stop.at, other.at));
}

// The stop after the one at the place, 1, or before it, -1, of those in order, where they have it.
export function after(stops: readonly Stop[], at: BarAt, step: 1 | -1): Stop | undefined {
  const index = stops.findIndex((stop) => compared(stop.at, at) === 0);

  return index === -1 ? undefined : stops[index + step];
}

export function isHunk({ file, at: [, bar] }: Stop): boolean {
  return file !== undefined && bar >= 0;
}

// The bars, in order, that focus moves on to once an action is done: the hunks', and those of files
// shown without hunks.
export function landings(stops: readonly Stop[]): Stop[] {
  return stops.filter((stop) => isHunk(stop) || stop.bare === true);
}

// Moves focus to the comment, or back to it.
export function toComment({ focus, back = focus }: ShownComment, isBack: boolean): void {
  (isBack ? back : focus)();
}

// Moves focus to the bar, or to anything else, if there's one, and shows it, where it's in a view.
export function moveTo(stop: Pick<ShownComment, "focus" | "show"> | undefined): void {
  stop?.focus();
  stop?.show?.();
}
