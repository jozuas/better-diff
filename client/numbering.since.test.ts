import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { hunkLines } from "../test/hunk-lines";
import { mergeBase } from "../test/merge-base";
import { shownOn, targetOf } from "./comments";
import type { NumberedLine } from "./lines";
import { commentableDiff, numberIn, numbered, numberedWith, reviewedFile } from "./numbering";
import type { CommentableDiff, Numbering } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

// How the review numbers the lines of the file's diff since the last review, as read.
function numberingOf(file: CommentableDiff, read: Pick<Diff, "review">): Numbering {
  const reviewed = reviewedFile(file, read);

  if (reviewed === undefined) {
    throw new Error("The diff isn't numbered.");
  }

  return reviewed.numbering;
}

function lineOf(kind: NumberedLine["kind"], oldNumber?: number, newNumber?: number): NumberedLine {
  return { kind, text: "", newline: true, runs: [], oldNumber, newNumber };
}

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

test("a line of a diff since the last review is commented on in the worktree, where it has it, on the new side, and where how the review numbers its lines isn't known, not on the old", () => {
  const file = {
    path: "a.txt",
    numbering: numberingOf({ diff: "sinceReview", path: "a.txt" }, {}),
  };

  const unchanged = lineOf("context", 3, 5);
  const inWorktree = { path: "a.txt", side: "new", line: 5 };

  expect(targetOf(file, unchanged)).toStrictEqual(inWorktree);
  expect(targetOf(file, unchanged, { column: "new" })).toStrictEqual(inWorktree);
  expect(targetOf(file, unchanged, { column: "old" })).toBeUndefined();
  expect(targetOf(file, lineOf("removed", 3))).toBeUndefined();
});

const kept = { kind: "context" } as const;
const removed = { kind: "removed" } as const;

// How the review numbers the lines of the worktree reviewed: HEAD has the first and the third, and
// the merge base the third and the fourth.
const review = {
  path: "a.txt",
  staged: [],
  unstaged: [],
  toHead: [{ oldStart: 1, newStart: 1, lines: [kept, removed, kept, removed, removed] }],
  toBase: {
    commit: mergeBase.commit,
    lines: [{ oldStart: 1, newStart: 1, lines: [removed, removed, kept, kept, removed] }],
  },
};

const since = {
  path: "a.txt",
  numbering: numberingOf({ diff: "sinceReview", path: "a.txt", base: mergeBase }, { review }),
};

test("a line removed since the last review is commented on as HEAD's, where HEAD still has it, or else as the merge base's, where that has it, and not where neither does", () => {
  const inHead = { path: "a.txt", side: "old" };

  expect([1, 2, 3, 4, 5].map((number) => targetOf(since, lineOf("removed", number)))).toStrictEqual(
    [
      { ...inHead, line: 1 },
      undefined,
      { ...inHead, line: 2 },
      { ...inHead, line: 2, base: mergeBase },
      undefined,
    ],
  );
});

test("a line of a diff since the last review shows the comments on it in the worktree on the newer side, those on it in HEAD and in the merge base on the older one, and all of them inline", () => {
  const unchanged = lineOf("context", 3, 7);
  const inHead = { path: "a.txt", side: "old", line: 2 };
  const inBase = { ...inHead, line: 1, base: mergeBase };
  const inWorktree = { path: "a.txt", side: "new", line: 7 };

  expect(shownOn(since, unchanged, "new")).toStrictEqual([inWorktree]);
  expect(shownOn(since, unchanged, "old")).toStrictEqual([inHead, inBase]);
  expect(shownOn(since, unchanged)).toStrictEqual([inHead, inWorktree, inBase]);
});

test("a diff since the last review has the merge base's lines commented on where it was read with its older lines numbered in the merge base of the branch the review is of, and the uncommitted changes don't rename its file", () => {
  const shown = { ...numberedWith(review), side: undefined, review, sinceReview: true };
  const inWorktree = { diff: "sinceReview", path: "a.txt" };

  expect(commentableDiff("a.txt", { ...shown, base: mergeBase })).toStrictEqual({
    ...inWorktree,
    base: mergeBase,
  });

  for (const elsewhere of [
    { base: undefined },
    { base: { ...mergeBase, commit: "bbbb2222" } },
    { base: mergeBase, from: mergeBase.commit, toBase: undefined },
    { base: mergeBase, review: { ...review, headPath: "b.txt" } },
  ]) {
    expect(commentableDiff("a.txt", { ...shown, ...elsewhere })).toStrictEqual(inWorktree);
  }
});

test("what a diff was read with is where its file is, in the uncommitted changes and in HEAD, and the merge base its older lines are numbered in, if they are, none of which are known of one read without it", () => {
  expect(numberedWith({ path: "a.txt" })).toStrictEqual({
    path: "a.txt",
    headPath: undefined,
    toBase: undefined,
  });
  expect(numberedWith({ ...review, headPath: "b.txt" })).toStrictEqual({
    path: "a.txt",
    headPath: "b.txt",
    toBase: mergeBase.commit,
  });
  expect(Object.values(numberedWith())).toStrictEqual([undefined, undefined, undefined]);
});
