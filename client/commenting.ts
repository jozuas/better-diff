import { anchored } from "./anchors";
import { rangeOf, shownOn, targetOf } from "./comments";
import type { CommentTarget, NumberedFile } from "./comments";
import { placeOfLine } from "./file-place";
import type { Cursor } from "./line-cursor";
import type { IndexedLine, NumberedLine } from "./lines";
import { isMarked } from "./marked-lines";
import type { LinesOn, MarkedLines } from "./marked-lines";
import { isSameLine, versionOf } from "./numbering";
import type { CommentableDiff, Version } from "./numbering";
import type { LineAt, PointedLine, PointerHandlers } from "./pointed";
import { quotesAll, quotesUnder } from "./quoted-lines";
import type { Quotes } from "./quoted-lines";
import type { Review } from "./review-context";
import type { LineRange } from "./selection";
import { sides } from "./side-by-side";
import type { Row, Side } from "./side-by-side";
import { besideNew, linesHeld, numberKeys, shownIn, threadAt } from "./under-line";
import type { FileComments, Thread } from "./under-line";

// How lines can be commented on, as a hunk's can: the file whose diff they're in, with how the
// review numbers its lines, the lines, which of them the pointer is over, and which are marked, and
// what moves focus from a comment back to the lines it's on, or without any, to their hunk's bar.
export interface Commenting {
  file: NumberedFile;
  lines: readonly NumberedLine[];
  pointed: PointedLine;
  marked: MarkedLines;
  onEnter: (lines?: Cursor) => void;
}

// What some of those lines are commented on with: the file, the lines, what shows under them, what
// hears the pointer come over a line, the line it's over, if it's one of them, what marks them, what
// moves focus back to those a comment's on, and the view's review.
export interface Commented {
  file: NumberedFile;
  lines: readonly NumberedLine[];
  shown: FileComments;
  pointer: (line: LineAt) => PointerHandlers;
  pointed: LineAt | undefined;
  marked: MarkedLines;
  onEnter: (lines?: Cursor) => void;
  review: Review;
}

// What the lines are commented on with in the view's review, if they can be commented on, and it
// has one.
export function commentedBy(
  review: Review | undefined,
  commenting: Commenting | undefined,
  pointed: LineAt | undefined,
): Commented | undefined {
  return review === undefined || commenting === undefined
    ? undefined
    : {
        file: commenting.file,
        lines: commenting.lines,
        shown: shownIn(review.commentsIn(commenting.file.path), commenting.file),
        pointer: commenting.pointed.pointer,
        pointed,
        marked: commenting.marked,
        onEnter: commenting.onEnter,
        review,
      };
}

// What a line is commented on with, where it can be: what hears the pointer, what starts a comment
// on it while the pointer is over it, what shows under it, if anything does, and where that is among
// the lines of the file in the worktree, whether it's removed, what moves focus from a comment under it
// back to the lines the comment's on, and those lines, where they're several and shown together, to mark
// them, and which of the lines something was on, as they were, show with it.
export interface LineComments {
  pointer: PointerHandlers | undefined;
  onComment: (() => void) | undefined;
  thread: Thread | undefined;
  place: number | undefined;
  isRemoved: boolean;
  onLines: ((comment?: CommentTarget) => void) | undefined;
  linesOn: ((comment: CommentTarget) => LinesOn | undefined) | undefined;
  quotes: Quotes;
}

const uncommented: LineComments = {
  pointer: undefined,
  onComment: undefined,
  thread: undefined,
  place: undefined,
  isRemoved: false,
  onLines: undefined,
  linesOn: undefined,
  quotes: quotesAll,
};

// The lines of the file's diff that a comment on several is on, where it shows under the one shown at
// its index, on the side, or inline. Undefined for one on one line, or whose first isn't one of those
// lines, as side by side one on the other side isn't.
function severalOf(
  { file, lines }: Pick<Commented, "file" | "lines">,
  { start }: Pick<CommentTarget, "start">,
  { index, side }: LineAt,
): Cursor | undefined {
  const first =
    start === undefined
      ? -1
      : lines.findIndex((line) => shownOn(file, line, side).some((on) => isSameLine(on, start)));

  return first === -1 ? undefined : { anchor: first, head: index, side };
}

// The line's, as shown at its index on the side, or inline, if there's one there, and it can be
// commented on there, or a thread shows under it, as under one that a commit removes. A comment's
// started on it with what tells it apart from the others of its version.
export function commentsOn(
  commented: Commented | undefined,
  shown: IndexedLine | undefined,
  side?: Side,
): LineComments {
  if (commented === undefined || shown === undefined) {
    return uncommented;
  }

  const { file, pointed, review, shown: comments } = commented;
  const target = targetOf(file, shown.line, { column: side });
  const thread = threadAt(comments, shownOn(file, shown.line, side), numberKeys(shown.line, side));

  if (target === undefined && thread === undefined) {
    return uncommented;
  }

  const at = { index: shown.index, side };

  return {
    pointer: target && commented.pointer(at),
    onComment:
      target !== undefined && pointed?.index === shown.index && pointed.side === side
        ? () => {
            review.onStart(anchored(target, shown, commented.lines, file.numbering));
          }
        : undefined,
    thread,
    place: thread && placeOfLine(commented.lines, shown.index, file),
    isRemoved: shown.line.kind === "removed",
    onLines: (comment) => {
      commented.onEnter(
        comment &&
          (severalOf(commented, comment, at) ?? { anchor: at.index, head: at.index, side }),
      );
    },
    linesOn: (comment) => {
      const lines = severalOf(commented, comment, at);

      return lines && { marked: commented.marked, lines };
    },
    quotes: quotesUnder(commented.lines, shown.index),
  };
}

// What each side's line of a row side by side is commented on with, as commentsOn has it, but for a
// thread of the pull request on a line both have, which shows under the new one alone.
export function rowComments(
  commented: Commented | undefined,
  row: Row,
): Record<Side, LineComments> {
  const old = commentsOn(commented, row.old, "old");
  const beside = commentsOn(commented, row.new, "new");

  return { old: { ...old, thread: besideNew(old.thread, beside.thread) }, new: beside };
}

// What a comment on the line shown among the lines of the file's diff is on, in the column, or
// inline, and in the review's version given alone, if one is, as targetOf has it, with what tells it
// apart from the others of its version, if it can be on it.
function anchoredOn(
  file: NumberedFile,
  lines: readonly NumberedLine[],
  shown: IndexedLine,
  column: Side | undefined,
  version?: Version,
): CommentTarget | undefined {
  const target = targetOf(file, shown.line, {
    column,
    versions: version === undefined ? undefined : [version],
  });

  return target === undefined ? undefined : anchored(target, shown, lines, file.numbering);
}

// What a comment started on a hunk's lines other than with the button over one is on, of the hunk's
// lines of the file's diff: with some of them selected, those from the first that can be commented
// on to the last, in the last one's version where it has the first, as an unchanged line is inline,
// and with none selected, the line the pointer is over, if any, each with what tells it apart from
// the others of its version. Undefined if that's none that can be commented on, or the lines can't
// be, as until it's known how the review numbers them.
export function startedOn(
  file: NumberedFile | undefined,
  lines: readonly NumberedLine[],
  selected?: LineRange,
  pointed?: LineAt,
): CommentTarget | undefined {
  if (file === undefined) {
    return undefined;
  }

  if (selected !== undefined) {
    const shown = lines
      .slice(selected.first, selected.last + 1)
      .map((line, at) => ({ index: selected.first + at, line }));

    const last = shown.flatMap((each) => anchoredOn(file, lines, each, selected.side) ?? []).at(-1);

    if (last === undefined) {
      return undefined;
    }

    const [first = last] = shown.flatMap(
      (each) =>
        anchoredOn(file, lines, each, selected.side, versionOf(last)) ??
        anchoredOn(file, lines, each, selected.side) ??
        [],
    );

    return rangeOf(first, last);
  }

  if (pointed === undefined) {
    return undefined;
  }

  const line = lines[pointed.index];

  return line === undefined
    ? undefined
    : anchoredOn(file, lines, { index: pointed.index, line }, pointed.side);
}

// Which of a diff's lines a block shows: those from `start` up to `end` inline, or side by side, those
// of its rows from `start` up to `end`.
export interface BlockLines {
  rows: readonly Row[] | undefined;
  start: number;
  end: number;
}

// An index no line has.
const none = -1;

// Whether the block shows a line that's one of those looked for, by its index.
function showsAny({ rows, start, end }: BlockLines, isOne: (index: number) => boolean): boolean {
  const shown =
    rows === undefined
      ? Array.from({ length: end - start }, (_, at) => start + at)
      : rows.slice(start, end).flatMap((row) => sides.map((side) => row[side]?.index ?? none));

  return shown.some(isOne);
}

// The line the pointer is over, of lines that can be commented on, if the block shows it.
export function pointedIn(
  commenting: Commenting | undefined,
  block: BlockLines,
): LineAt | undefined {
  const line = commenting?.pointed.line();

  return line !== undefined && showsAny(block, (index) => index === line.index) ? line : undefined;
}

// The lines marked, of lines that can be commented on, if the block shows any of them.
export function markedIn(
  commenting: Commenting | undefined,
  block: BlockLines,
): Cursor | undefined {
  const lines = commenting?.marked.lines();

  return showsAny(block, (index) => isMarked(lines, index, lines?.side)) ? lines : undefined;
}

function subscribeToNothing(): () => void {
  return () => {};
}

// What subscribes to the line the pointer is over, or to those marked, of lines that can be commented
// on, or to nothing, for lines that can't be.
export function subscribeTo(
  to: "pointed" | "marked",
  commenting?: Commenting,
): (listener: () => void) => () => void {
  return commenting?.[to].subscribe ?? subscribeToNothing;
}

// What says how many lines of the file's diff show though they're unchanged, for what shows under the
// last of them, on either side, as inline, of what the view's review shows under the file's lines, by
// what it shows under each file's: none while they can't be commented on.
export function linesCommented(
  commentsIn: Review["commentsIn"] | undefined,
  file: NumberedFile | undefined,
): (line: NumberedLine) => number {
  if (commentsIn === undefined || file === undefined) {
    return () => 0;
  }

  const shown = shownIn(commentsIn(file.path), file);

  return (line) => linesHeld(threadAt(shown, shownOn(file, line), numberKeys(line)));
}

// Whether something on the file of the diff has its unchanged lines show, as a comment of the view's
// review does, while its lines can be commented on.
export function hasComments(
  review: Review | undefined,
  file: CommentableDiff | undefined,
): boolean {
  return review !== undefined && file !== undefined && review.commentedOn(file.path);
}
