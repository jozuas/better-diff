import { expect, test } from "vitest";

import { shownOn, targetOf } from "./comments";
import type { NumberedFile } from "./comments";
import type { NumberedLine } from "./lines";
import { reviewedFile } from "./numbering";

// A line of a committed diff, with its numbers in the version the diff goes from and in the one it
// goes to, HEAD.
function lineOf(oldNumber?: number, newNumber?: number): NumberedLine {
  return { kind: "context", text: "x", newline: true, runs: [], oldNumber, newNumber };
}

// The file `a.txt` of a committed diff that goes to HEAD, which the uncommitted changes have at
// `b.txt`, without HEAD's second line, which the worktree removes.
function committedFile(): NumberedFile {
  const file = reviewedFile(
    { diff: "committed", path: "b.txt" },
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
