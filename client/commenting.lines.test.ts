import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { idleReview } from "../test/commenting";
import { numberedFile } from "../test/comments";
import { underLines } from "../test/pull-threads";
import { leavingOut, selectedLines } from "../test/selected-lines";
import { commentedBy, commentsOn, startedOn } from "./commenting";
import type { Commenting } from "./commenting";
import { shownOn } from "./comments";
import type { CommentTarget, NumberedFile } from "./comments";
import { rangeOf } from "./line-cursor";
import type { Cursor } from "./line-cursor";
import type { IndexedLine, NumberedLine } from "./lines";
import { markedLines } from "./marked-lines";
import { isSameLine } from "./numbering";
import { pointedLine } from "./pointed";
import type { Review } from "./review-context";
import type { Side } from "./side-by-side";

const review: Review = {
  ...idleReview(),
  commentsIn: () => underLines(),
  commentedOn: () => false,
  editing: undefined,
  revealing: undefined,
};

// The line the comment shows under, in the column, or inline.
function shownUnder(
  numbered: NumberedFile,
  lines: readonly NumberedLine[],
  comment: CommentTarget,
  column: Side | undefined,
): IndexedLine | undefined {
  return lines
    .map((each, index) => ({ index, line: each }))
    .find((each) => shownOn(numbered, each.line, column).some((on) => isSameLine(on, comment)));
}

// What moves focus back from the comment, shown under the line, in the column, or inline, with the lines
// it's moved to, and what gives the lines it's on, with what marks them.
function goingBack(
  numbered: NumberedFile,
  lines: readonly NumberedLine[],
  comment: CommentTarget,
  column?: Side,
) {
  const onEnter = vi.fn<Commenting["onEnter"]>();
  const marked = markedLines();

  const commented = commentedBy(
    review,
    { file: numbered, lines, pointed: pointedLine(), marked, onEnter },
    { index: 0, side: column },
  );

  const { onLines, linesOn } = commentsOn(
    commented,
    shownUnder(numbered, lines, comment, column),
    column,
  );

  return { onLines, linesOn, marked, entered: () => onEnter.mock.calls.map(([to]) => to) };
}

// The lines focus goes back to from the comment, shown under the line, in the column, or inline.
function enteredFrom(
  numbered: NumberedFile,
  lines: readonly NumberedLine[],
  comment: CommentTarget,
  column?: Side,
): Cursor[] {
  const { onLines, entered } = goingBack(numbered, lines, comment, column);

  onLines?.(comment);

  return entered().flatMap((to) => (to === undefined ? [] : [to]));
}

test("focus goes back from a comment to the lines it's on, which start the same comment again, none outside those it was started on", () => {
  fc.assert(
    fc.property(selectedLines, leavingOut, ({ lines, range }, numbering) => {
      const numbered: NumberedFile = { path: "a.txt", numbering };
      const started = startedOn(numbered, lines, range);

      fc.pre(started !== undefined);

      const back = enteredFrom(numbered, lines, started, range.side);
      const again = back.map((cursor) => rangeOf(cursor, range.file, range.hunk));

      expect(again.map((entered) => startedOn(numbered, lines, entered))).toStrictEqual([started]);

      for (const { first, last } of again) {
        expect(first).toBeGreaterThanOrEqual(range.first);
        expect(last).toBeLessThanOrEqual(range.last);
      }

      expect(back.map(({ head }) => head)).toStrictEqual([
        shownUnder(numbered, lines, started, range.side)?.index,
      ]);
    }),
  );
});

const text = { newline: true, runs: [] };

// A removed line and the added one after it, as a changed line is.
const changed: NumberedLine[] = [
  { ...text, kind: "removed", text: "one", oldNumber: 1, newNumber: undefined },
  { ...text, kind: "added", text: "ONE", oldNumber: undefined, newNumber: 1 },
];

test("focus goes back from a comment from a removed line to an added one to both inline, and side by side, to the one on the side it shows on", () => {
  const file = numberedFile("a.txt");

  const onBoth: CommentTarget = {
    path: "a.txt",
    side: "new",
    line: 1,
    start: { side: "old", line: 1 },
  };

  expect(enteredFrom(file, changed, onBoth)).toStrictEqual([
    { anchor: 0, head: 1, side: undefined },
  ]);
  expect(enteredFrom(file, changed, onBoth, "new")).toStrictEqual([
    { anchor: 1, head: 1, side: "new" },
  ]);
});

test("without the comment whose lines it goes back to, focus goes to their hunk's bar, with no lines", () => {
  const onOne: CommentTarget = { path: "a.txt", side: "new", line: 1 };
  const { onLines, entered } = goingBack(numberedFile("a.txt"), changed, onOne);

  onLines?.();

  expect(entered()).toStrictEqual([undefined]);
});

// The lines a comment's on, shown under the line, in the column, or inline, if it's on several, and they
// can be marked, which they are by its hunk's.
function linesMarked(
  numbered: NumberedFile,
  lines: readonly NumberedLine[],
  comment: CommentTarget,
  column?: Side,
): Cursor[] {
  const { linesOn, marked } = goingBack(numbered, lines, comment, column);
  const on = linesOn?.(comment);

  return on?.marked === marked ? [on.lines] : [];
}

test("the lines a comment on several is on are those focus goes back to, to mark them, and one on one line has none", () => {
  fc.assert(
    fc.property(selectedLines, leavingOut, ({ lines, range }, numbering) => {
      const numbered: NumberedFile = { path: "a.txt", numbering };
      const started = startedOn(numbered, lines, range);

      fc.pre(started !== undefined);

      const back = enteredFrom(numbered, lines, started, range.side);
      const several = back.filter(() => started.start !== undefined);

      expect(linesMarked(numbered, lines, started, range.side)).toStrictEqual(several);
    }),
  );
});

test("side by side, no lines are marked of a comment that starts on the other side", () => {
  const file = numberedFile("a.txt");
  const start = { side: "old", line: 1 } as const;
  const onBoth: CommentTarget = { path: "a.txt", side: "new", line: 1, start };

  expect(linesMarked(file, changed, onBoth)).toStrictEqual([
    { anchor: 0, head: 1, side: undefined },
  ]);
  expect(linesMarked(file, changed, onBoth, "new")).toStrictEqual([]);
});
