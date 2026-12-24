import * as fc from "fast-check";

import type { NumberedLine } from "../client/lines";
import type { Numbering } from "../client/numbering";
import type { LineRange } from "../client/selection";
import type { Side } from "../client/side-by-side";
import { hunkLines } from "./hunk-lines";

// How the review numbers lines, but for those of the numbers in each version, which it hasn't, as a
// line only the index has, or one the worktree removes: of an uncommitted diff, whose old column
// has HEAD's lines and new column the worktree's, or of a committed one, whose new column has both.
export const leavingOut = fc
  .record({
    head: fc.uniqueArray(fc.nat(20)),
    worktree: fc.uniqueArray(fc.nat(20)),
    headIn: fc.constantFrom<Side>("old", "new"),
  })
  .map((missing): Numbering => ({
    head: {
      column: missing.headIn,
      number: (number) => (missing.head.includes(number) ? undefined : number),
    },
    worktree: {
      column: "new",
      number: (number) => (missing.worktree.includes(number) ? undefined : number),
    },
  }));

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
