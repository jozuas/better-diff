import { expect, test } from "vitest";

import { hunkOf } from "../test/hunk-lines";
import { reviewOf } from "./attachment";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";
import { lineLabel, linkLabel, reviewList } from "./review-list";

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

const branch = {
  base: "origin/main",
  files: ["a.txt", "b.txt"].map((path) => ({ path, hunks })),
};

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

test("comments on lines the branch added are listed after the others, under their files again, by their lines in HEAD, marked as committed", () => {
  const files = reviewList(comments, diffOf, branch);

  expect(
    files.map(({ path, committed, comments: listed }) => [
      path,
      committed,
      listed.map((each) => [lineLabel(each), linkLabel(each)]),
    ]),
  ).toStrictEqual([
    ["a.txt", false, [["2 staged", "Show line 2 of a.txt"]]],
    ["b.txt", false, [["+1 staged", "Show line 1 of b.txt"]]],
    [
      "a.txt",
      true,
      [
        ["+3 committed", "Show line 3 of a.txt"],
        ["4–5 committed", "Show lines 4–5 of a.txt"],
      ],
    ],
    ["b.txt", true, [["+4 committed", "Show line 4 of b.txt"]]],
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
