import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { idleReview } from "../test/commenting";
import { numberedFile, reviewComments } from "../test/comments";
import { hunkLines } from "../test/hunk-lines";
import { underLines } from "../test/pull-threads";
import { commentedBy, commentsOn, markedIn, pointedIn, subscribeTo } from "./commenting";
import type { Commented, Commenting } from "./commenting";
import { shownOn, targetOf } from "./comments";
import type { Editing, NumberedFile, ReviewComment } from "./comments";
import type { Cursor } from "./line-cursor";
import type { NumberedLine } from "./lines";
import { markedLines } from "./marked-lines";
import { pointedLine } from "./pointed";
import type { LineAt } from "./pointed";
import { quotesAll } from "./quoted-lines";
import type { Review } from "./review-context";
import { rowsOf, shows } from "./side-by-side";
import type { Side } from "./side-by-side";
import { threadAt } from "./under-line";

const file = numberedFile("a.txt");

// The view's review, with the comments, and the one being written, if any, under the lines of the
// file's diffs, and nothing under any other file's.
function reviewOf(comments: readonly ReviewComment[], editing?: Editing): Review {
  const shown = underLines({ comments, editing });

  return {
    commentsIn: (path) => (path === file.path ? shown : underLines()),
    commentedOn: (path) => comments.some((comment) => comment.path === path),
    editing,
    revealing: undefined,
    ...idleReview(),
  };
}

function commentingOf(lines: readonly NumberedLine[] = []): Commenting {
  return {
    file,
    lines,
    pointed: pointedLine(),
    marked: markedLines(),
    onEnter: vi.fn<Commenting["onEnter"]>(),
  };
}

test("lines are commented on only where they can be, in a view that reviews", () => {
  const review = reviewOf([]);
  const commenting = commentingOf();
  const pointed = { index: 1, side: undefined };

  expect(commentedBy(review, commenting, pointed)).toStrictEqual({
    file,
    lines: commenting.lines,
    shown: { ...review.commentsIn(file.path), ownThreads: new Map() },
    pointer: commenting.pointed.pointer,
    pointed,
    marked: commenting.marked,
    onEnter: commenting.onEnter,
    review,
  });
  expect(commentedBy(undefined, commenting, pointed)).toBeUndefined();
  expect(commentedBy(review, undefined, pointed)).toBeUndefined();
});

const sides = fc.constantFrom<Side | undefined>(undefined, "old", "new");

// The line the pointer is over: any of a few, on any side, or none.
const pointedAt = fc.option(fc.record({ index: fc.nat(4), side: sides }), { nil: undefined });

// What commenting on the lines gives each, in parts that compare as values: whether it hears the
// pointer, whether it can start a comment, what shows under it, and whether it's removed.
function partsOf(commented: Commented, lines: readonly NumberedLine[], side: Side | undefined) {
  return lines.map((line, index) => {
    const comments = commentsOn(commented, { index, line }, side);

    return {
      pointer: comments.pointer === commented.pointer({ index, side }),
      starts: comments.onComment !== undefined,
      thread: comments.thread,
      isRemoved: comments.isRemoved,
    };
  });
}

// What each line the side shows, or that shows inline, is commented on with: what hears the pointer
// come over it, a button that starts a comment while it's over it, its comments, and whether it's removed.
function expectedParts(
  commented: Commented,
  lines: readonly NumberedLine[],
  side: Side | undefined,
  pointed: LineAt | undefined,
) {
  return lines.map((line, index) => {
    const target = targetOf(file, line, { column: side });
    const shown = shows(side, line.kind) && target !== undefined;

    return {
      pointer: shown,
      starts: shown && pointed?.index === index && pointed.side === side,
      thread: shown ? threadAt(commented.shown, shownOn(file, line, side)) : undefined,
      isRemoved: shown && line.kind === "removed",
    };
  });
}

test("a line shown can be commented on: it hears the pointer, starts a comment while the pointer's over it, and shows its comments", () => {
  fc.assert(
    fc.property(hunkLines, sides, pointedAt, reviewComments, (lines, side, pointed, comments) => {
      const commenting = commentingOf(lines);
      const review = reviewOf(comments.map((comment) => ({ ...comment, path: file.path })));

      const commented = {
        file,
        lines,
        shown: review.commentsIn(file.path),
        pointer: commenting.pointed.pointer,
        pointed,
        marked: commenting.marked,
        onEnter: commenting.onEnter,
        review,
      };

      expect(partsOf(commented, lines, side)).toStrictEqual(
        expectedParts(commented, lines, side, pointed),
      );
    }),
  );
});

// An unchanged line, saying its number in HEAD, which is one less than its number in the worktree.
function unchangedLine(text: string, oldNumber: number): NumberedLine {
  return { kind: "context", text, newline: true, runs: [], oldNumber, newNumber: oldNumber + 1 };
}

const three = unchangedLine("three", 3);
const unchangedLines = [unchangedLine("two", 2), three, unchangedLine("four", 4)];

test("the button over a line starts a comment on it, with what tells it apart from the other lines of its version", () => {
  const commenting = commentingOf(unchangedLines);
  const review = reviewOf([]);

  const comments = commentsOn(
    {
      file,
      lines: commenting.lines,
      shown: review.commentsIn(file.path),
      pointer: commenting.pointed.pointer,
      pointed: { index: 1, side: "old" },
      marked: commenting.marked,
      onEnter: commenting.onEnter,
      review,
    },
    { index: 1, line: three },
    "old",
  );

  comments.onComment?.();

  expect(review.onStart).toHaveBeenCalledWith({
    path: "a.txt",
    side: "old",
    line: 3,
    anchor: { text: "three", before: ["two"], after: ["four"] },
  });
});

// What the review numbers a line of a version it hasn't.
function notInReview(): number | undefined {
  return undefined;
}

test("lines that can't be commented on, or aren't there, have nothing to comment with", () => {
  const commenting = commentingOf();
  const review = reviewOf([]);

  const line: NumberedLine = {
    kind: "added",
    text: "new",
    newline: true,
    runs: [],
    oldNumber: undefined,
    newNumber: 1,
  };

  const commented = {
    file,
    lines: [line],
    shown: review.commentsIn(file.path),
    pointer: commenting.pointed.pointer,
    pointed: undefined,
    marked: commenting.marked,
    onEnter: commenting.onEnter,
    review,
  };

  const nothing = {
    pointer: undefined,
    onComment: undefined,
    thread: undefined,
    place: undefined,
    isRemoved: false,
    onLines: undefined,
    linesOn: undefined,
    quotes: quotesAll,
  };

  expect(commentsOn(undefined, { index: 0, line })).toStrictEqual(nothing);
  expect(commentsOn(commented, undefined, "new")).toStrictEqual(nothing);
  expect(commentsOn(commented, { index: 0, line }, "old")).toStrictEqual(nothing);

  // A line only the index has, staged and then changed in the worktree.
  const indexOnly: NumberedFile = {
    ...file,
    numbering: {
      head: { column: "old", number: notInReview, has: () => false },
      worktree: { column: "new", number: notInReview, has: () => false },
    },
  };

  const onLine = reviewOf([{ path: file.path, side: "new", line: 1, id: 1, body: "" }]);

  expect(
    commentsOn(
      { ...commented, file: indexOnly, shown: onLine.commentsIn(indexOnly.path), review: onLine },
      { index: 0, line },
      "new",
    ),
  ).toStrictEqual(nothing);
});

// Whether the line at the index is among those from `start` up to `end` of the lines inline, or
// of their rows side by side.
function isShown(
  lines: readonly NumberedLine[],
  sideBySide: boolean,
  index: number,
  [start, end]: [number, number],
): boolean {
  return sideBySide
    ? rowsOf(lines, new Map())
        .slice(start, end)
        .some((row) => row.old?.index === index || row.new?.index === index)
    : index >= start && index < end;
}

// Lines marked, on any side.
const markedAt = fc.record({ anchor: fc.nat(8), head: fc.nat(8), side: sides });

const span = fc
  .tuple(fc.nat(8), fc.nat(8))
  .map(([one, other]): [number, number] => [Math.min(one, other), Math.max(one, other)]);

// Lines that can be commented on, with the pointer over the line, if there's one.
function pointedOver(line: LineAt | undefined): Commenting {
  const commenting = commentingOf();

  if (line !== undefined) {
    commenting.pointed.pointer(line).onPointerEnter();
  }

  return commenting;
}

// The line the pointer is over, as the commenting has it, if the block shows it.
function shownIn(
  commenting: Commenting,
  lines: readonly NumberedLine[],
  sideBySide: boolean,
  block: [number, number],
): LineAt | undefined {
  const line = commenting.pointed.line();

  return line !== undefined && isShown(lines, sideBySide, line.index, block) ? line : undefined;
}

function rowsIf(lines: readonly NumberedLine[], sideBySide: boolean) {
  return sideBySide ? rowsOf(lines, new Map()) : undefined;
}

test("a block has the line the pointer is over only if it shows it", () => {
  fc.assert(
    fc.property(hunkLines, fc.boolean(), pointedAt, span, (lines, sideBySide, pointed, block) => {
      const commenting = pointedOver(pointed);
      const rows = rowsIf(lines, sideBySide);
      const [start, end] = block;

      expect(pointedIn(commenting, { rows, start, end })).toBe(
        shownIn(commenting, lines, sideBySide, block),
      );
      expect(pointedIn(undefined, { rows, start, end })).toBeUndefined();
    }),
  );
});

// The lines marked, if the block shows any of them.
function shownOf(
  marked: Cursor,
  lines: readonly NumberedLine[],
  sideBySide: boolean,
  block: [number, number],
): Cursor | undefined {
  const first = Math.min(marked.anchor, marked.head);
  const count = Math.abs(marked.anchor - marked.head) + 1;
  const indices = Array.from({ length: count }, (_, at) => first + at);

  return indices.some((index) => isShown(lines, sideBySide, index, block)) ? marked : undefined;
}

test("a block has the lines marked only if it shows any of them", () => {
  fc.assert(
    fc.property(hunkLines, fc.boolean(), markedAt, span, (lines, sideBySide, marked, block) => {
      const commenting = commentingOf();
      const rows = rowsIf(lines, sideBySide);
      const [start, end] = block;

      commenting.marked.mark(marked);

      expect(markedIn(commenting, { rows, start, end })).toBe(
        shownOf(marked, lines, sideBySide, block),
      );
      expect(markedIn(undefined, { rows, start, end })).toBeUndefined();
    }),
  );
});

test("lines that can be commented on hear the pointer move between them, and others hear nothing", () => {
  const commenting = commentingOf();
  const heard = vi.fn<() => void>();
  const unsubscribe = subscribeTo("pointed", commenting)(heard);

  commenting.pointed.pointer({ index: 0, side: undefined }).onPointerEnter();
  unsubscribe();
  commenting.pointed.pointer({ index: 1, side: undefined }).onPointerEnter();

  expect(heard).toHaveBeenCalledTimes(1);
  expect(subscribeTo("pointed")(heard)).toBeTypeOf("function");
});

test("lines that can be commented on hear which of them are marked, and the pointer doesn't tell those", () => {
  const commenting = commentingOf();
  const heard = vi.fn<() => void>();

  subscribeTo("marked", commenting)(heard);
  commenting.pointed.pointer({ index: 0, side: undefined }).onPointerEnter();
  commenting.marked.mark({ anchor: 0, head: 1, side: undefined });

  expect(heard).toHaveBeenCalledTimes(1);
});
