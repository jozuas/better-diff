import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { asNumbered, committedEarlier, partlyStaged } from "../test/comments";
import { filePath } from "../test/file-names";
import { hunkLines } from "../test/hunk-lines";
import { mergeBase } from "../test/merge-base";
import { targetOf } from "./comments";
import type { NumberedLine } from "./lines";
import {
  commentableDiff,
  fileKey,
  numberIn,
  numbered,
  reviewedFile,
  keptIn,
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

// A line of a committed diff, with the number in the version the diff goes to, and another in the
// one it goes from.
function committedLine(number?: number): NumberedLine {
  return { kind: "context", text: "", newline: true, runs: [], oldNumber: 99, newNumber: number };
}

// The column of an uncommitted diff that shows each of the review's versions.
const uncommittedColumns = [
  ["head", "old"],
  ["worktree", "new"],
] as const;

test("a comment on a line of HEAD is kept on the old side, one on a line of the worktree on the new one, and one on a line of the merge base on the old one, with which merge base that is", () => {
  const numbering = { ...asNumbered, mergeBase: { ...asNumbered.head, base: mergeBase } };

  const lines = [
    ["head", { side: "old", line: 99 }],
    ["worktree", { side: "new", line: 2 }],
    ["mergeBase", { side: "old", line: 99, base: mergeBase }],
  ] as const;

  for (const [version, line] of lines) {
    expect(keptIn(committedLine(2), version, numbering)).toStrictEqual(line);
    expect(versionOf(line)).toBe(version);
  }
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

// The number in the last of a file's versions of the line with the text, which no other has, where
// each of them has it, as a line of an earlier commit that every version since has is still there.
function kept(versions: readonly (readonly string[])[], text: string): number | undefined {
  return versions.every((version) => version.includes(text))
    ? (versions.at(-1) ?? []).indexOf(text) + 1
    : undefined;
}

// The numbers in HEAD and in the worktree of as many lines of the version a committed diff goes to,
// from its first.
function numbersOf(count: number, numbering: Numbering) {
  const lines = Array.from({ length: count }, (_, at) => committedLine(at + 1));

  return {
    head: lines.map((line) => numbered(line, "head", numbering)),
    worktree: lines.map((line) => numbered(line, "worktree", numbering)),
  };
}

test("a line of HEAD's version, which a committed diff goes to, is numbered in HEAD as the diff numbers it, and in the worktree where the index and the worktree still have it, as it's numbered there", () => {
  fc.assert(
    fc.property(partlyStaged, filePath, ({ versions, diffs: read }, path) => {
      const { head, index, worktree } = versions;

      const numbering = numberingOf(
        { diff: "committed", path },
        { review: { path, staged: read.staged.hunks, unstaged: read.unstaged.hunks } },
      );

      expect(numbersOf(head.length, numbering)).toStrictEqual({
        head: head.map((_, at) => at + 1),
        worktree: head.map((text) => kept([index, worktree], text)),
      });
    }),
  );
});

test("a line of an earlier commit's version, which a committed diff goes to, is numbered in HEAD where HEAD still has it, and in the worktree where the index and the worktree have it too, as it's numbered there", () => {
  fc.assert(
    fc.property(committedEarlier, filePath, ({ commit, toHead, since }, path) => {
      const { versions, diffs: read } = since;
      const { head, index, worktree } = versions;

      const numbering = numberingOf(
        { diff: "committed", path },
        { review: { path, toHead, staged: read.staged.hunks, unstaged: read.unstaged.hunks } },
      );

      expect(numbersOf(commit.length, numbering)).toStrictEqual({
        head: commit.map((text) => kept([head], text)),
        worktree: commit.map((text) => kept([head, index, worktree], text)),
      });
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

const committed = { side: undefined, sinceReview: false, from: mergeBase.commit, base: mergeBase };

test("a committed diff that goes from the merge base of the branch the review is of has that's lines commented on too, and one that goes from elsewhere hasn't", () => {
  const review = { path: "a.txt", staged: [], unstaged: [] };
  const inHead = { diff: "committed", path: "a.txt" };

  expect(commentableDiff("a.txt", { ...committed, review })).toStrictEqual({
    ...inHead,
    base: mergeBase,
  });

  for (const elsewhere of [{ from: "bbbb2222" }, { from: null }, { base: undefined }]) {
    expect(commentableDiff("a.txt", { ...committed, review, ...elsewhere })).toStrictEqual(inHead);
  }
});

test("a committed diff of a file the uncommitted changes rename has none of the merge base's lines commented on, as the branch has no diff of it at the path they give it", () => {
  const review = { ...renamed, headPath: "a.txt" };

  expect(commentableDiff("a.txt", { ...committed, review })).toStrictEqual({
    diff: "committed",
    path: "b.txt",
  });
});

test("the older lines of a committed diff that goes from the merge base are numbered in that as the diff numbers them, and those of others in no merge base", () => {
  const review = { path: "a.txt", staged: [], unstaged: [] };
  const from = numberingOf({ diff: "committed", path: "a.txt", base: mergeBase }, { review });
  const elsewhere = numberingOf({ diff: "committed", path: "a.txt" }, { review });

  fc.assert(
    fc.property(hunkLines, (lines) => {
      expect(lines.map((line) => numbered(line, "mergeBase", from))).toStrictEqual(
        lines.map(({ oldNumber }) => oldNumber),
      );
      expect(
        lines.filter((line) => numbered(line, "mergeBase", elsewhere) !== undefined),
      ).toStrictEqual([]);

      for (const version of ["head", "worktree"] as const) {
        expect(lines.map((line) => numbered(line, version, from))).toStrictEqual(
          lines.map((line) => numbered(line, version, elsewhere)),
        );
      }
    }),
  );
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
