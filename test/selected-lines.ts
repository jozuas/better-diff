import * as fc from "fast-check";

import type { NumberedLine } from "../client/lines";
import type { Numbering } from "../client/numbering";
import type { LineRange } from "../client/selection";
import type { Side } from "../client/side-by-side";
import { hunkLines } from "./hunk-lines";
import { mergeBase } from "./merge-base";

// The lines the review hasn't of each version, by their numbers, and the columns of a diff that have
// HEAD's lines, and the merge base's, if any has.
interface LeftOut {
  head: readonly number[];
  worktree: readonly number[];
  columns: { head: Side; mergeBase?: Side };
}

function numberingWithout({ head, worktree, columns }: LeftOut): Numbering {
  const numbering: Numbering = {
    head: {
      column: columns.head,
      number: (number) => (head.includes(number) ? undefined : number),
      has: (number) => !head.includes(number),
    },
    worktree: {
      column: "new",
      number: (number) => (worktree.includes(number) ? undefined : number),
      has: (number) => !worktree.includes(number),
    },
  };

  if (columns.mergeBase !== undefined) {
    numbering.mergeBase = {
      column: columns.mergeBase,
      number: (number) => number,
      has: () => true,
      base: mergeBase,
    };
  }

  return numbering;
}

// How the review numbers lines, but for those of the numbers in each version, which it hasn't, as a
// line only the index has, or one the worktree removes: of an uncommitted diff, whose old column
// has HEAD's lines and new column the worktree's, or of a committed one, whose new column has both,
// and whose old one can have the merge base's.
export const leavingOut = fc
  .record({
    head: fc.uniqueArray(fc.nat(20)),
    worktree: fc.uniqueArray(fc.nat(20)),
    columns: fc.constantFrom<LeftOut["columns"]>(
      { head: "old" },
      { head: "new" },
      { head: "new", mergeBase: "old" },
    ),
  })
  .map(numberingWithout);

// Lines selected of a hunk's lines, inline or on either side, from a first to a last, of those it
// has.
function rangeIn(lines: readonly NumberedLine[]): fc.Arbitrary<LineRange> {
  const index = fc.nat(Math.max(0, lines.length - 1));

  return fc.tuple(index, index).chain(([one, other]) => {
    const range = { file: 0, hunk: 0, first: Math.min(one, other), last: Math.max(one, other) };

    return fc.constantFrom<LineRange>(range, { ...range, side: "old" }, { ...range, side: "new" });
  });
}

export const selectedLines = hunkLines.chain((lines) =>
  fc.record({ lines: fc.constant(lines), range: rangeIn(lines) }),
);
