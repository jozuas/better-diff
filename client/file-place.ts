import { placeRemoved } from "../shared/removed";
import type { NumberedFile } from "./comments";
import { numberLines } from "./lines";
import type { NumberedLine } from "./lines";
import { numbered } from "./numbering";
import type { LineRange } from "./selection";

type Hunk = Parameters<typeof numberLines>[0];

// A place in a file, by its path, and by the numbers the worktree has the file's lines at: 0 at the
// file's start, and between two of them for what the worktree doesn't have between the two, as a line
// removed.
export interface FilePlace {
  path: string;
  line: number;
}

// Where focus is in the files listed, or in their diffs, and what it's in there under a line, if
// anything, by its keys as text.
export interface FocusedAt extends FilePlace {
  keys: readonly string[];
}

function byText(one: string, other: string): number {
  return Number(one > other) - Number(one < other);
}

// Whether one place comes before the other, less than 0, after it, more than 0, or neither: by the
// files' paths, and in one file, by its lines.
export function byPlace(one: FilePlace, other: FilePlace): number {
  return byText(one.path, other.path) || one.line - other.line;
}

// Whether focus is in the same place both times.
export function isSameFocus(one: FocusedAt, other: FocusedAt): boolean {
  return byPlace(one, other) === 0 && one.keys.join("\n") === other.keys.join("\n");
}

// Where the line at the index comes among its file's in the worktree, of lines shown one after
// another, by what the worktree has each at, if it has it: at its own, or among those removed after the
// nearest one before it, or before the nearest one after it, and where the worktree has none of them,
// from the first one's number in the diff, and so among those removed from the file's start, where all
// are.
export function placeAmong(
  lines: readonly NumberedLine[],
  index: number,
  inWorktree: (line: NumberedLine) => number | undefined,
): number {
  const numbers = lines.map(inWorktree);
  const own = numbers[index];

  if (own !== undefined) {
    return own;
  }

  const last = numbers.slice(0, index).findLastIndex((number) => number !== undefined);
  const before = numbers[last];

  if (before !== undefined) {
    return placeRemoved(before, index - last);
  }

  const after = numbers.find((number) => number !== undefined);

  if (after !== undefined) {
    return placeRemoved(after - 1, index + 1);
  }

  const [first] = lines;
  const number = (first?.oldNumber ?? first?.newNumber ?? 0) + index;

  return lines.every(({ newNumber }) => newNumber === undefined) ? placeRemoved(0, number) : number;
}

// Where the line at the index comes among its file's in the worktree, of a diff's lines, as the review
// numbers those of the file, or the diff does where it isn't known how the review does.
export function placeOfLine(
  lines: readonly NumberedLine[],
  index: number,
  file: Pick<NumberedFile, "numbering"> | undefined,
): number {
  return placeAmong(lines, index, (line) =>
    file === undefined ? line.newNumber : numbered(line, "worktree", file.numbering),
  );
}

// Where focus in the hunk's bar is among its file's lines: on the first of those selected, or with
// none, before all of the hunk's.
export function placeInHunk(
  hunk: Hunk,
  selected: Pick<LineRange, "first"> | undefined,
  file: NumberedFile | undefined,
): number {
  const lines = numberLines(hunk);

  return selected === undefined
    ? placeOfLine(lines, 0, file) - 0.125
    : placeOfLine(lines, selected.first, file);
}
