import { expect, test } from "vitest";

import { mergeBase } from "../test/merge-base";
import { underLines } from "../test/pull-threads";
import { rangeNumbers, rangeOf, shownOn, targetOf } from "./comments";
import type { NumberedFile, ReviewComment } from "./comments";
import type { NumberedLine } from "./lines";
import { reviewedFile } from "./numbering";
import type { CommentableDiff } from "./numbering";
import { threadAt } from "./under-line";

// A line of a committed diff, with its numbers in the version the diff goes from and in the one it
// goes to, HEAD.
function lineOf(oldNumber?: number, newNumber?: number): NumberedLine {
  return { kind: "context", text: "x", newline: true, runs: [], oldNumber, newNumber };
}

// The file `a.txt` of a committed diff that goes to HEAD, which the uncommitted changes have at
// `b.txt`, without HEAD's second line, which the worktree removes, and with the merge base, if it goes
// from that.
function committedFile(from: Pick<CommentableDiff, "base"> = {}): NumberedFile {
  const file = reviewedFile(
    { diff: "committed", path: "b.txt", ...from },
    {
      review: {
        path: "b.txt",
        staged: [],
        unstaged: [{ oldStart: 2, newStart: 1, lines: [{ kind: "removed" }] }],
      },
    },
  );

  if (file === undefined) {
    throw new Error("The diff isn't numbered.");
  }

  return file;
}

const file = committedFile();
const sides = [undefined, "new"] as const;

test.each(sides)(
  "a comment on a line of a committed diff that the worktree still has is on the worktree's line, of the file as the uncommitted changes have it, inline and on the diff's newer side",
  (side) => {
    expect(targetOf(file, lineOf(7, 3), { column: side })).toStrictEqual({
      path: "b.txt",
      side: "new",
      line: 2,
    });
    expect(targetOf(file, lineOf(undefined, 1), { column: side })).toStrictEqual({
      path: "b.txt",
      side: "new",
      line: 1,
    });
  },
);

test.each(sides)(
  "a comment on a line of a committed diff that the uncommitted changes remove is on HEAD's line, inline and on the diff's newer side",
  (side) => {
    expect(targetOf(file, lineOf(7, 2), { column: side })).toStrictEqual({
      path: "b.txt",
      side: "old",
      line: 2,
    });
  },
);

test("no comment is on the older side of a committed diff, nor on a line it removes, which HEAD hasn't", () => {
  expect(targetOf(file, lineOf(3, 3), { column: "old" })).toBeUndefined();
  expect(targetOf(file, lineOf(3))).toBeUndefined();
  expect(targetOf(file, lineOf(3), { column: "old" })).toBeUndefined();
  expect(targetOf(file, lineOf(3), { column: "new" })).toBeUndefined();
});

test.each(sides)(
  "a line of a committed diff shows the comments on HEAD's line and on the worktree's, inline and on the diff's newer side, and none on its older side",
  (side) => {
    expect(shownOn(file, lineOf(7, 3), side)).toStrictEqual([
      { path: "b.txt", side: "old", line: 3 },
      { path: "b.txt", side: "new", line: 2 },
    ]);
    expect(shownOn(file, lineOf(7, 2), side)).toStrictEqual([
      { path: "b.txt", side: "old", line: 2 },
    ]);
    expect(shownOn(file, lineOf(3, 3), "old")).toStrictEqual([]);
  },
);

const fromBase = committedFile({ base: mergeBase });

test("side by side, a comment on the older side of a committed diff that goes from the merge base is on the merge base's line, and one on its newer side as in any other", () => {
  const inBase = { path: "b.txt", side: "old", base: mergeBase };

  expect(targetOf(fromBase, lineOf(7, 3), { column: "old" })).toStrictEqual({ ...inBase, line: 7 });
  expect(targetOf(fromBase, lineOf(7), { column: "old" })).toStrictEqual({ ...inBase, line: 7 });
  expect(targetOf(fromBase, lineOf(7), { column: "new" })).toBeUndefined();
  expect(targetOf(fromBase, lineOf(undefined, 3), { column: "old" })).toBeUndefined();

  for (const number of [1, 2, 3]) {
    expect(targetOf(fromBase, lineOf(7, number), { column: "new" })).toStrictEqual(
      targetOf(file, lineOf(7, number), { column: "new" }),
    );
  }
});

test("inline, a comment on a line the diff from the merge base removes is on the merge base's line, and one on a line it has unchanged is on the worktree's, or else HEAD's", () => {
  expect(targetOf(fromBase, lineOf(7))).toStrictEqual({
    path: "b.txt",
    side: "old",
    line: 7,
    base: mergeBase,
  });
  expect(targetOf(fromBase, lineOf(7, 3))).toStrictEqual({ path: "b.txt", side: "new", line: 2 });
  expect(targetOf(fromBase, lineOf(7, 2))).toStrictEqual({ path: "b.txt", side: "old", line: 2 });
});

// A comment pending on the line of the file.
function onLine(id: number, target: Omit<ReviewComment, "id" | "body" | "path">): ReviewComment {
  return { path: "b.txt", ...target, id, body: "" };
}

test("a line of a diff from the merge base shows the comments on it of each version the side it shows on has, or of all, inline, in the order they were made", () => {
  const inWorktree = onLine(1, { side: "new", line: 2 });
  const inBase = onLine(2, { side: "old", line: 3, base: mergeBase });
  const inHead = onLine(3, { side: "old", line: 3 });
  const shownIn = underLines({ comments: [inWorktree, inBase, inHead] });

  const shown = ([undefined, "old", "new"] as const).map(
    (side) => threadAt(shownIn, shownOn(fromBase, lineOf(3, 3), side))?.comments,
  );

  expect(shown).toStrictEqual([[inWorktree, inBase, inHead], [inBase], [inWorktree, inHead]]);
});

test("a comment is on several lines from a line of the merge base to another, or to one of HEAD's or the worktree's, though their numbers and sides are the same, and says of which it is", () => {
  const inBase = { path: "b.txt", side: "old", line: 3, base: mergeBase } as const;
  const later = { ...inBase, line: 5 };
  const inHead = { path: "b.txt", side: "old", line: 3 } as const;
  const inWorktree = { path: "b.txt", side: "new", line: 4 } as const;
  const start = { side: "old", line: 3, base: mergeBase };

  expect(rangeOf(inBase, inBase)).toBe(inBase);
  expect(rangeOf(inBase, later)).toStrictEqual({ ...later, start });
  expect(rangeOf(inBase, inHead)).toStrictEqual({ ...inHead, start });
  expect(
    [
      rangeOf(inBase, later),
      rangeOf(inBase, inWorktree),
      rangeOf(inBase, inHead),
      rangeOf(inHead, inBase),
      rangeOf(inHead, inWorktree),
    ].map(rangeNumbers),
  ).toStrictEqual(["3\u20135", "\u22123 to +4", "\u22123 to +3", "+3 to \u22123", "\u22123 to +4"]);
});
