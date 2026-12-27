import type { Anchor } from "./review";
import type { Between } from "./versions";

// The text without the whitespace git's --ignore-all-space ignores, which Hide whitespace diffs with:
// spaces, tabs, and `\r` and `\n`, but not other spaces, as a non-breaking one, whose change it shows.
export function squeezed(text: string): string {
  return text.replaceAll(/[\t\n\r ]/gu, "");
}

// How many lines either side of a comment's line are kept with it, at most, to tell where it is by once
// it's changed.
const reach = 150;

const digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// How many digits a line's written as, the most a mark can be, and what each character of the line
// makes it that many times as much by, so that lines with the same characters in another order have
// other marks.
const width = 4;
const marks = 16_777_213;
const step = 65_599;

// A number that tells a line from almost any other, by its text without whitespace.
function markOf(text: string): number {
  let mark = 0;

  for (const character of text) {
    mark = (mark * step + (character.codePointAt(0) ?? 0)) % marks;
  }

  return mark;
}

function written(lines: readonly string[]): string {
  return lines
    .map(markOf)
    .flatMap((mark) =>
      Array.from({ length: width }, (_, place) =>
        digits.charAt(Math.floor(mark / digits.length ** place) % digits.length),
      ),
    )
    .join("");
}

function readFrom(text: string): number[] {
  return Array.from({ length: text.length / width }, (_, line) =>
    Array.from(
      { length: width },
      (__, place) => digits.indexOf(text.charAt(line * width + place)) * digits.length ** place,
    ).reduce((mark, digit) => mark + digit),
  );
}

// The lines of a version, without whitespace, around the one at the index, as they're kept with a
// comment on it.
export function nearbyOf(lines: readonly string[], index: number): NonNullable<Anchor["nearby"]> {
  return {
    before: written(lines.slice(Math.max(0, index - reach), index)),
    after: written(lines.slice(index + 1, index + 1 + reach)),
  };
}

// How far from where a line was it's looked for, as aligning versions takes as long as one is long
// times how long the other is.
const farthest = 2000;

// How much more it's worth that one more line's found than that those found are close together: more
// than they can be apart.
const isFound = 2 ** 32;

// Which of the lines each of those nearby is, by its index, or undefined for one that none is, in the
// order both are in: as many of them as can be, as a diff keeps them, with as few others between them
// as can be, and of those as good, the ones that end nearest `last`, or of two as near, the first.
function aligned(
  nearby: readonly number[],
  lines: readonly number[],
  last: number,
): (number | undefined)[] {
  const columns = lines.length + 1;
  // What it's worth how as many of those nearby are found in as many of the lines, by both.
  const worth = new Float64Array((nearby.length + 1) * columns);

  function at(row: number, column: number): number {
    return worth[row * columns + column] ?? 0;
  }

  function paired(row: number, column: number): number {
    return nearby[row - 1] === lines[column - 1] ? at(row - 1, column - 1) + isFound : 0;
  }

  for (let row = 1; row <= nearby.length; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      worth[row * columns + column] = Math.max(
        at(row - 1, column),
        at(row, column - 1) - 1,
        paired(row, column),
      );
    }
  }

  let row = nearby.length;
  let column = 0;

  for (const index of lines.keys()) {
    const end = index + 1;
    const more = at(row, end) - at(row, column);

    if (more > 0 || (more === 0 && Math.abs(end - last) < Math.abs(column - last))) {
      column = end;
    }
  }

  const found = Array.from<number | undefined>({ length: nearby.length });

  while (at(row, column) > 0) {
    if (at(row, column) === at(row - 1, column)) {
      row -= 1;
    } else if (at(row, column) === paired(row, column)) {
      row -= 1;
      column -= 1;
      found[row] = column;
    } else {
      column -= 1;
    }
  }

  return found;
}

// Where a line a comment was on is among the lines of a version: which of them it is, by its number, if
// it's there, and which each of the lines kept with it is, and the nearest of those either side of it,
// between which are the lines in its place.
export interface Followed {
  line: number | undefined;
  above: readonly (number | undefined)[];
  below: readonly (number | undefined)[];
  between: Between;
}

function follow(anchor: Anchor, number: number, lines: readonly string[]): Followed {
  const { text, before, after, nearby } = anchor;
  const above = readFrom(nearby?.before ?? written(before.map(squeezed)));
  const below = readFrom(nearby?.after ?? written(after.map(squeezed)));
  const from = Math.max(0, number - 1 - farthest);

  const found = aligned(
    [...above, markOf(squeezed(text)), ...below],
    lines.slice(from, number + farthest).map(markOf),
    number - from + below.length,
  ).map((index) => (index === undefined ? undefined : from + index + 1));

  const over = found.slice(0, above.length);
  const under = found.slice(above.length + 1);
  const next = under.find((each) => each !== undefined);

  // The start of the file, where it was as near as the lines kept, and none of them is there, or else
  // as many lines before what's after it as there were.
  const start =
    above.length === number - 1
      ? 0
      : Math.max(0, Math.min(next ?? number + 1, lines.length + 1) - 2);

  const previous = over.findLast((each) => each !== undefined) ?? start;

  const end =
    nearby !== undefined && below.length < reach
      ? lines.length + 1
      : Math.min(lines.length, previous + 1) + 1;

  return {
    line: found[above.length],
    above: over,
    below: under,
    between: { before: previous, after: next ?? end },
  };
}

interface Known {
  number: number;
  found: Followed;
}

const known = new WeakMap<readonly string[], WeakMap<Anchor, Known>>();

// Where the line the anchor is of, which had the number, is among the lines of a version, without
// whitespace, by those around it, found once for each version.
export function followed(anchor: Anchor, number: number, lines: readonly string[]): Followed {
  const inLines = known.get(lines) ?? new WeakMap<Anchor, Known>();
  const last = inLines.get(anchor);

  if (last?.number === number) {
    return last.found;
  }

  const found = follow(anchor, number, lines);

  known.set(lines, inLines);
  inLines.set(anchor, { number, found });

  return found;
}
