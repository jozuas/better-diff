import { expect, test } from "vitest";

import { hunkOf } from "../test/hunk-lines";
import { branchOf, mergeBase } from "../test/merge-base";
import { reviewOf } from "./attachment";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";
import { lineLabel, lineTag, linkLabel, reviewList } from "./review-list";

const lines = ["one", "two", "three", "four", "five", "six"];

const staged = [hunkOf(0, 1, ["+zero"])];

// The diffs of a file the index has a line more at the start of, as the worktree does.
function diffOf({ diff, path }: CommentedFile) {
  return {
    kind: diff === "staged" ? ("text" as const) : ("unchanged" as const),
    hunks: diff === "staged" ? staged : [],
    contents: ["zero", ...lines].map((text) => ({ text, runs: [] })),
    review: { path, staged, unstaged: [] },
  };
}

// The branch having added the lines from the third to the fifth to each of the files.
const hunks = [hunkOf(1, 1, [" one", " two", "+three", "+four", "+five", " six"])];

const branch = branchOf({ path: "a.txt", hunks }, { path: "b.txt", hunks });

// A comment on the line of the worktree, or the lines up to it.
function commentOn(path: string, id: number, line: number, start?: number): ReviewComment {
  const comment = { path, side: "new", line, id, body: "Why?" } as const;

  return start === undefined ? comment : { ...comment, start: { side: "new", line: start } };
}

const comments = [
  commentOn("a.txt", 1, 6, 5),
  commentOn("b.txt", 2, 5),
  commentOn("a.txt", 3, 4),
  commentOn("b.txt", 4, 1),
  commentOn("a.txt", 5, 2),
];

test("comments on lines the branch added are listed after the others, under their files again, by their lines in HEAD, and only the others are uncommitted, where their lines are changed", () => {
  const files = reviewList(comments, diffOf, branch);

  expect(
    files.map(({ path, committed, comments: listed }) => [
      path,
      committed,
      listed.map((each) => [lineLabel(each), lineTag(each), linkLabel(each)]),
    ]),
  ).toStrictEqual([
    ["a.txt", false, [["2", undefined, "Show line 2 of a.txt"]]],
    ["b.txt", false, [["+1", "uncommitted", "Show line 1 of b.txt"]]],
    [
      "a.txt",
      true,
      [
        ["+3", undefined, "Show line 3 of a.txt"],
        ["4–5", undefined, "Show lines 4–5 of a.txt"],
      ],
    ],
    ["b.txt", true, [["+4", undefined, "Show line 4 of b.txt"]]],
  ]);
});

test("the review lists the comments in the order it sends them", () => {
  const listed = reviewList(comments, diffOf, branch).flatMap((file) => file.comments);

  expect(listed.map(({ comment }) => comment)).toStrictEqual(
    reviewOf("/repository", comments, diffOf, branch).sent,
  );
});

test("without the branch, as while it isn't read, or without a base, comments on lines it added are listed among the others", () => {
  const files = reviewList(comments, diffOf);

  expect(files.map(({ path, committed }) => [path, committed])).toStrictEqual([
    ["a.txt", false],
    ["b.txt", false],
  ]);
  expect(reviewList(comments, diffOf, null)).toStrictEqual(files);
});

test("a comment whose line is one of the merge base is marked as on the base, by its name, and one from there to a line the branch has isn't", () => {
  const inBase = { side: "old", base: mergeBase } as const;
  const onBase = { path: "a.txt", ...inBase, body: "Why?" };

  const changing = branchOf({
    path: "a.txt",
    hunks: [hunkOf(1, 1, [" one", "-TWO", "+two", " three"])],
    head: lines,
  });

  const files = reviewList(
    [
      { ...onBase, line: 2, id: 1 },
      { ...onBase, line: 3, id: 2 },
      { ...onBase, line: 3, start: { ...inBase, line: 2 }, id: 3 },
      { ...commentOn("a.txt", 4, 3), start: { ...inBase, line: 2 } },
    ],
    diffOf,
    changing,
  );

  expect(
    files.flatMap(({ comments: listed }) =>
      listed.map((each) => [lineLabel(each), lineTag(each), linkLabel(each)]),
    ),
  ).toStrictEqual([
    ["\u22122", "on origin/main", "Show line 2 of a.txt"],
    ["\u22122 to +2", undefined, "Show lines \u22122 to +2 of a.txt"],
    ["3", "on origin/main", "Show line 3 of a.txt"],
    ["2\u20133", "on origin/main", "Show lines 2\u20133 of a.txt"],
  ]);
});

test("each comment's place among its file's lines is its line's number in the worktree, whatever it's sent of, and where the worktree hasn't its line, after the line before it, and where it's in no diff, where it was made", () => {
  const onBase = { path: "a.txt", side: "old", base: mergeBase, body: "Why?" } as const;

  const changing = branchOf({
    path: "a.txt",
    hunks: [hunkOf(1, 1, [" one", "-TWO", "+two", " three"])],
    head: lines,
  });

  const placed = reviewList(
    [
      { ...onBase, line: 1, id: 1 },
      { ...onBase, line: 2, id: 2 },
      commentOn("a.txt", 3, 3),
      commentOn("a.txt", 4, 1),
      commentOn("a.txt", 5, 99),
    ],
    diffOf,
    changing,
  ).flatMap((file) => file.comments);

  expect(new Map(placed.map(({ comment, order }) => [comment.id, order]))).toStrictEqual(
    new Map([
      [4, 1],
      [5, 99],
      [1, 2],
      [2, 2.5],
      [3, 3],
    ]),
  );
});

test("a comment on a line of HEAD the worktree has removed is placed between the lines around it there", () => {
  const removed = [hunkOf(1, 1, [" one", "-two", " three"])];

  const [file] = reviewList(
    [{ path: "a.txt", side: "old", line: 2, id: 1, body: "Why?" }],
    ({ diff, path }) => ({
      ...{
        staged: { kind: "unchanged" as const, hunks: [] },
        unstaged: { kind: "text" as const, hunks: removed },
      }[diff],
      review: { path, staged: [], unstaged: removed },
    }),
  );

  expect(file?.comments.map(({ order }) => order)).toStrictEqual([1.5]);
});
