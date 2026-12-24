import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { asNumbered, partlyStaged } from "../test/comments";
import { filePath } from "../test/file-names";
import { hunkLines } from "../test/hunk-lines";
import { targetOf } from "./comments";
import type { NumberedLine } from "./lines";
import {
  commentableDiff,
  fileKey,
  numberIn,
  numbered,
  reviewedFile,
  sideOf,
  versionOf,
} from "./numbering";
import type { CommentableDiff, CommentedFile, Numbering } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

const diffs = fc.constantFrom<CommentedFile["diff"]>("unstaged", "staged");

const file = fc.record({ diff: diffs, path: filePath });

function sameDiff(one: CommentedFile, other: CommentedFile): boolean {
  return one.diff === other.diff && one.path === other.path;
}

test("two diffs have the same key only if they're the same diff of the same file", () => {
  fc.assert(
    fc.property(file, file, (one, other) => {
      expect(fileKey(one) === fileKey(other)).toBe(sameDiff(one, other));
    }),
  );
});

// The column of an uncommitted diff that shows each of the review's versions.
const uncommittedColumns = [
  ["head", "old"],
  ["worktree", "new"],
] as const;

test("a comment on a line of HEAD is kept on the old side, and one on a line of the worktree on the new one", () => {
  expect([sideOf("head"), sideOf("worktree")]).toStrictEqual(["old", "new"]);
  expect([versionOf({ side: "old" }), versionOf({ side: "new" })]).toStrictEqual([
    "head",
    "worktree",
  ]);
});

test("a file whose diffs change nothing of each other's versions has its lines numbered as its diffs number them", () => {
  fc.assert(
    fc.property(hunkLines, fc.constantFrom(...uncommittedColumns), (lines, [version, column]) => {
      expect(lines.map((line) => numbered(line, version, asNumbered))).toStrictEqual(
        lines.map((line) => numberIn(line, column)),
      );
    }),
  );
});

// What the numbering gives each number up to a few past the lines the diffs number, in HEAD and then
// in the worktree.
function mapped(numbering: Numbering | undefined) {
  return (["head", "worktree"] as const).map((version) =>
    Array.from({ length: 4 }, (_, at) => numbering?.[version].number(at + 1)),
  );
}

// What a version the review has no lines of gives each of those numbers.
const noLines = [undefined, undefined, undefined, undefined];

function oneLine(kind: "added" | "removed") {
  return { kind, text: "x", newline: true, runs: [] };
}

// A partly staged file's diffs: the index adds a line before HEAD's, and the worktree removes the
// index's second.
const staged = [{ oldStart: 0, newStart: 1, lines: [oneLine("added")] }];
const unstaged = [{ oldStart: 2, newStart: 1, lines: [oneLine("removed")] }];

// How the review numbers the lines of the partly staged file's diffs.
const partly = { path: "a.txt", staged, unstaged };

test("a partly staged file's diff, as read, is numbered by its other diff's hunks", () => {
  const unstagedFile = reviewedFile({ diff: "unstaged", path: "a.txt" }, { review: partly });
  const stagedFile = reviewedFile({ diff: "staged", path: "a.txt" }, { review: partly });

  expect(mapped(unstagedFile?.numbering)).toStrictEqual([
    [undefined, 1, 2, 3],
    [1, 2, 3, 4],
  ]);
  expect(mapped(stagedFile?.numbering)).toStrictEqual([
    [1, 2, 3, 4],
    [1, undefined, 2, 3],
  ]);
  expect([unstagedFile?.path, stagedFile?.path]).toStrictEqual(["a.txt", "a.txt"]);
});

test("a diff read without what the review numbers its lines by, as while its file's diffs were read of different lines of the index, isn't numbered", () => {
  expect(reviewedFile({ diff: "unstaged", path: "a.txt" }, {})).toBeUndefined();
});

// How the review numbers the lines of the file's diff, as read, which it's numbered by.
function numberingOf(...read: Parameters<typeof reviewedFile>): Numbering {
  const reviewed = reviewedFile(...read);

  if (reviewed === undefined) {
    throw new Error("The diff isn't numbered.");
  }

  return reviewed.numbering;
}

test.each(["unstaged", "staged"] as const)(
  "the %s diff of a file whose other diff changes nothing has HEAD's lines on its old side and the worktree's on its new one, numbered as it numbers them",
  (diff) => {
    const numbering = numberingOf(
      { diff, path: "a.txt" },
      { review: { path: "a.txt", staged: [], unstaged: [] } },
    );

    fc.assert(
      fc.property(hunkLines, fc.constantFrom(...uncommittedColumns), (lines, [version, column]) => {
        expect(lines.map((line) => numbered(line, version, numbering))).toStrictEqual(
          lines.map((line) => numberIn(line, column)),
        );
      }),
    );
  },
);

// A line of a committed diff, with the number in the version the diff goes to, and another in the
// one it goes from.
function committedLine(number?: number): NumberedLine {
  return { kind: "context", text: "", newline: true, runs: [], oldNumber: 99, newNumber: number };
}

// The number in the worktree of the line with the text, which no other has, where the index and
// the worktree both have it, as a line HEAD has is still the worktree's.
function inWorktree(
  { index, worktree }: { index: readonly string[]; worktree: readonly string[] },
  text: string,
): number | undefined {
  return index.includes(text) && worktree.includes(text) ? worktree.indexOf(text) + 1 : undefined;
}

test("a line of the version a committed diff goes to is numbered in HEAD as the diff numbers it, and in the worktree where the index and the worktree still have it, as it's numbered there", () => {
  fc.assert(
    fc.property(partlyStaged, filePath, ({ versions, diffs: read }, path) => {
      const numbering = numberingOf(
        { diff: "committed", path },
        { review: { path, staged: read.staged.hunks, unstaged: read.unstaged.hunks } },
      );

      const numbers = versions.head.map((_, at) => at + 1);

      expect(
        numbers.map((number) => numbered(committedLine(number), "head", numbering)),
      ).toStrictEqual(numbers);
      expect(
        numbers.map((number) => numbered(committedLine(number), "worktree", numbering)),
      ).toStrictEqual(versions.head.map((text) => inWorktree(versions, text)));
    }),
  );
});

test("a line a committed diff removes, which HEAD hasn't, is numbered in neither of the review's versions", () => {
  const numbering = numberingOf(
    { diff: "committed", path: "a.txt" },
    { review: { path: "a.txt", staged: [], unstaged: [] } },
  );

  expect(numbered(committedLine(), "head", numbering)).toBeUndefined();
  expect(numbered(committedLine(), "worktree", numbering)).toBeUndefined();
});

// How the review numbers lines where the staged diff or the unstaged one numbers none, as where
// HEAD, the index or the worktree is a binary file.
const withoutStaged = { path: "a.txt", unstaged };
const withoutUnstaged = { path: "a.txt", staged };

test.each<[CommentableDiff["diff"], string, NonNullable<Diff["review"]>, (number | undefined)[][]]>(
  [
    ["staged", "unstaged", withoutUnstaged, [[1, 2, 3, 4], noLines]],
    ["staged", "staged", withoutStaged, [noLines, [1, undefined, 2, 3]]],
    ["unstaged", "staged", withoutStaged, [noLines, [1, 2, 3, 4]]],
    ["unstaged", "unstaged", withoutUnstaged, [[undefined, 1, 2, 3], noLines]],
    ["committed", "unstaged", withoutUnstaged, [[1, 2, 3, 4], noLines]],
    ["committed", "staged", withoutStaged, [noLines, noLines]],
  ],
)(
  "a diff's lines are numbered in HEAD only where the staged diff numbers lines, and in the worktree only where the unstaged one does, by the diffs between them: the %s diff's, where the %s diff numbers none",
  (diff, _, review, expected) => {
    expect(mapped(numberingOf({ diff, path: "a.txt" }, { review }))).toStrictEqual(expected);
  },
);

const renamed = { path: "b.txt", staged: [], unstaged: [] };

test("an uncommitted diff's lines are commented on as its file's, at its path", () => {
  fc.assert(
    fc.property(
      filePath,
      diffs,
      fc.option(fc.constant(renamed), { nil: undefined }),
      fc.boolean(),
      (path, side, read, sinceReview) => {
        expect(commentableDiff(path, { side, review: read, sinceReview })).toStrictEqual({
          diff: side,
          path,
        });
      },
    ),
  );
});

test("a committed diff's lines are commented on as those of the file the uncommitted changes have, at the path they have it at, as where they rename it", () => {
  expect(
    commentableDiff("a.txt", { side: undefined, review: renamed, sinceReview: false }),
  ).toStrictEqual({
    diff: "committed",
    path: "b.txt",
  });
});

test("a committed diff read without how the review numbers its lines has none that can be commented on", () => {
  expect(
    commentableDiff("a.txt", { side: undefined, review: undefined, sinceReview: false }),
  ).toBeUndefined();
});

test("a diff since the last review has its lines commented on as those of the worktree's file, at its path, without reading how the review numbers them", () => {
  const commentable = commentableDiff("a.txt", {
    side: undefined,
    review: undefined,
    sinceReview: true,
  });

  expect(commentable).toStrictEqual({ diff: "sinceReview", path: "a.txt" });
  expect(reviewedFile({ diff: "sinceReview", path: "a.txt" }, {})?.path).toBe("a.txt");
});

test("a line of a diff since the last review is numbered in the worktree as the diff numbers it, and in HEAD by no number, as it isn't known there", () => {
  const numbering = numberingOf({ diff: "sinceReview", path: "a.txt" }, {});

  fc.assert(
    fc.property(hunkLines, (lines) => {
      expect(lines.map((line) => numbered(line, "worktree", numbering))).toStrictEqual(
        lines.map((line) => numberIn(line, "new")),
      );
      expect(lines.filter((line) => numbered(line, "head", numbering) !== undefined)).toStrictEqual(
        [],
      );
    }),
  );
});

test("a line of a diff since the last review is commented on in the worktree, where it has it, on the new side and not on the old", () => {
  const since = {
    path: "a.txt",
    numbering: numberingOf({ diff: "sinceReview", path: "a.txt" }, {}),
  };

  const line: NumberedLine = { ...oneLine("added"), kind: "context", oldNumber: 3, newNumber: 5 };
  const inWorktreeNow = { path: "a.txt", side: "new", line: 5 };

  expect(targetOf(since, line)).toStrictEqual(inWorktreeNow);
  expect(targetOf(since, line, { column: "new" })).toStrictEqual(inWorktreeNow);
  expect(targetOf(since, line, { column: "old" })).toBeUndefined();
  expect(
    targetOf(since, { ...oneLine("removed"), oldNumber: 3, newNumber: undefined }),
  ).toBeUndefined();
});
