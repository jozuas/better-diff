import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { idleReview } from "../test/commenting";
import { numberedFile, reviewComments } from "../test/comments";
import { hunkLines } from "../test/hunk-lines";
import { onLines, pullThread, underLines } from "../test/pull-threads";
import { commentsOn, rowComments } from "./commenting";
import type { Commented, LineComments } from "./commenting";
import { shownOn } from "./comments";
import type { ReviewComment } from "./comments";
import type { NumberedLine } from "./lines";
import { markedLines } from "./marked-lines";
import { pointedLine } from "./pointed";
import type { LineAt } from "./pointed";
import { rowsOf } from "./side-by-side";

const file = numberedFile("a.txt");

// The lines commented on with the comments, and a thread of the pull request on each of the lines at
// the indices, named after it, with the pointer over one of them.
function commentedOf(
  lines: readonly NumberedLine[],
  at: readonly number[],
  comments: readonly ReviewComment[],
  pointed: LineAt,
): Commented {
  const threads = lines.flatMap((line, index) =>
    at.includes(index)
      ? shownOn(file, line).map((target) => onLines(pullThread({ id: `t${index}` }), target))
      : [],
  );

  const shown = underLines({
    threads,
    comments: comments.map((comment) => ({ ...comment, path: file.path })),
  });

  return {
    file,
    lines,
    shown,
    pointer: pointedLine().pointer,
    pointed,
    marked: markedLines(),
    onEnter: vi.fn<Commented["onEnter"]>(),
    review: {
      commentsIn: () => shown,
      commentedOn: () => true,
      editing: undefined,
      revealing: undefined,
      ...idleReview(),
    },
  };
}

function threadsUnder({ thread }: LineComments): string[] {
  return (thread?.pullThreads ?? []).map(({ thread: { id } }) => id);
}

// What a side's line is commented on with but for the pull request's threads, in parts that compare
// as values.
function partsOf({ pointer, onComment, thread }: LineComments) {
  return { pointer, starts: onComment !== undefined, comments: thread?.comments ?? [] };
}

const pointedAt = fc.record({ index: fc.nat(4), side: fc.constantFrom("old", "new") } as const);

// Which added line each of some removed ones is level with, by their indices, as any may be.
const partners = fc.array(fc.tuple(fc.nat(6), fc.nat(6))).map((pairs) => new Map(pairs));

test("side by side, each thread of the pull request on a line of a row shows once in it, on the new side where that has the line, and each side is commented on otherwise as its line is alone", () => {
  fc.assert(
    fc.property(
      fc.record({ lines: hunkLines, partners }),
      fc.uniqueArray(fc.nat(6)),
      reviewComments,
      pointedAt,
      (hunk, at, comments, pointed) => {
        const commented = commentedOf(hunk.lines, at, comments, pointed);

        const rows = rowsOf(hunk.lines, hunk.partners).map((row) => ({
          shown: rowComments(commented, row),
          old: commentsOn(commented, row.old, "old"),
          new: commentsOn(commented, row.new, "new"),
          on: [row.old, row.new].flatMap((line) => at.filter((index) => index === line?.index)),
        }));

        expect(
          rows.map(({ shown }) =>
            [...threadsUnder(shown.old), ...threadsUnder(shown.new)].toSorted(),
          ),
        ).toStrictEqual(
          rows.map(({ on }) => [...new Set(on)].map((index) => `t${index}`).toSorted()),
        );
        expect(rows.map(({ shown }) => threadsUnder(shown.new))).toStrictEqual(
          rows.map((row) => threadsUnder(row.new)),
        );
        expect(rows.map(({ shown }) => [partsOf(shown.old), partsOf(shown.new)])).toStrictEqual(
          rows.map((row) => [partsOf(row.old), partsOf(row.new)]),
        );
      },
    ),
  );
});
