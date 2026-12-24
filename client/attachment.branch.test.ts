import type { RpcOutput } from "@getpaseo/plugin";
import { expect, test, vi } from "vitest";

import type { diffRpc } from "../shared/diff";
import { hunkOf } from "../test/hunk-lines";
import { branchOf } from "../test/merge-base";
import { placedByFile, reviewOf } from "./attachment";
import type { Branch } from "./branch-review";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

type Hunks = Diff["hunks"];

type Read = Pick<Diff, "hunks" | "contents" | "review" | "kind">;

// A file's diffs, by its lines in the index and in the worktree and the hunks of each of its diffs,
// each none where it changes nothing.
function readOf(
  { index, worktree }: { index: readonly string[]; worktree: readonly string[] },
  { staged = [], unstaged = [] }: Partial<Record<CommentedFile["diff"], Hunks>> = {},
): (file: CommentedFile) => Read {
  return ({ diff, path }) => ({
    kind: (diff === "staged" ? staged : unstaged).length > 0 ? "text" : "unchanged",
    hunks: diff === "staged" ? staged : unstaged,
    contents: (diff === "staged" ? index : worktree).map((text) => ({ text, runs: [] })),
    review: { path, staged, unstaged },
  });
}

const lines = ["one", "two", "three", "four", "five", "six"];

// A file without uncommitted changes.
const clean = readOf({ index: lines, worktree: lines });

// The same, but that the review has no lines of HEAD's, as where that has a binary file.
function withoutHead(file: CommentedFile): Read {
  return { ...clean(file), review: { path: file.path, unstaged: [] } };
}

// The branch having added the lines from the third to the fifth, to each of the files.
function added(...paths: string[]): Branch {
  const hunks = [hunkOf(1, 1, [" one", " two", "+three", "+four", "+five", " six"])];

  return branchOf(...paths.map((path) => ({ path, hunks })));
}

let ids = 0;

function commentOn(path: string, line: number, start?: number): ReviewComment {
  ids += 1;

  const comment = { path, side: "new", line, id: ids, body: "Why?" } as const;

  return start === undefined ? comment : { ...comment, start: { side: "new", line: start } };
}

// What each attachment of the review of the comments is of, and has.
function sentOf(
  ...review: Parameters<typeof reviewOf> extends [string, ...infer Rest] ? Rest : never
) {
  return reviewOf("/repository", ...review).attachments.map(({ mode, baseRef, comments }) => [
    mode,
    baseRef,
    comments.map(
      ({ filePath, side, lineNumber, body }) => `${filePath} ${side} ${lineNumber} ${body}`,
    ),
  ]);
}

test("a comment on a line the branch added is sent as of the branch against its base, with its lines around it, numbered in the base and in HEAD, under its hunk's header", () => {
  expect(reviewOf("/repository", [commentOn("a.txt", 5, 4)], clean, added("a.txt"))).toMatchObject({
    attachments: [
      {
        type: "review",
        mimeType: "application/paseo-review",
        cwd: "/repository",
        mode: "base",
        baseRef: "origin/main",
        comments: [
          {
            filePath: "a.txt",
            side: "new",
            lineNumber: 5,
            body: "Lines 4–5: Why?",
            context: {
              hunkHeader: "@@ -1,3 +1,6 @@",
              targetLine: { oldLineNumber: null, newLineNumber: 5, type: "add", content: "five" },
              lines: [
                { oldLineNumber: 1, newLineNumber: 1, type: "context", content: "one" },
                { oldLineNumber: 2, newLineNumber: 2, type: "context", content: "two" },
                { oldLineNumber: null, newLineNumber: 3, type: "add", content: "three" },
                { oldLineNumber: null, newLineNumber: 4, type: "add", content: "four" },
                { oldLineNumber: null, newLineNumber: 5, type: "add", content: "five" },
                { oldLineNumber: 3, newLineNumber: 6, type: "context", content: "six" },
              ],
            },
          },
        ],
      },
    ],
    unsent: [],
  });
});

test("the comments on the uncommitted changes are sent first, and then those on the branch's, each by file and line, and neither without one", () => {
  const comments = [
    commentOn("a.txt", 5),
    commentOn("b.txt", 4),
    commentOn("b.txt", 1),
    commentOn("a.txt", 3),
  ];

  const branch = added("a.txt", "b.txt");
  const review = reviewOf("/repository", comments, clean, branch);

  expect(sentOf(comments, clean, branch)).toStrictEqual([
    ["uncommitted", null, ["b.txt new 1 Why?"]],
    ["base", "origin/main", ["a.txt new 3 Why?", "a.txt new 5 Why?", "b.txt new 4 Why?"]],
  ]);
  expect(review.sent).toStrictEqual([comments[2], comments[3], comments[0], comments[1]]);
  expect(sentOf([commentOn("a.txt", 3)], clean, branch)).toHaveLength(1);
  expect(sentOf([commentOn("a.txt", 3)], clean, null)).toStrictEqual([
    ["uncommitted", null, ["a.txt new 3 Why?"]],
  ]);
});

test("a file is listed among those sent as of the uncommitted changes, or as of the branch, only where it has such a comment", () => {
  const comments = [commentOn("a.txt", 3), commentOn("b.txt", 1)];

  expect(
    placedByFile(comments, clean, added("a.txt", "b.txt")).map(({ path, base }) => [path, base]),
  ).toStrictEqual([
    ["b.txt", null],
    ["a.txt", "origin/main"],
  ]);
});

test("a comment on a line HEAD numbers otherwise than the worktree is sent on HEAD's, where the branch added it, and one with a line the uncommitted changes change is sent as of those", () => {
  // The index has zero before HEAD's lines, and the worktree FOUR for four.
  const diffs = readOf(
    { index: ["zero", ...lines], worktree: ["zero", "one", "two", "three", "FOUR", "five", "six"] },
    {
      staged: [hunkOf(1, 1, ["+zero", " one", " two", " three"])],
      unstaged: [hunkOf(2, 2, [" one", " two", " three", "-four", "+FOUR", " five", " six"])],
    },
  );

  const comments = [
    commentOn("a.txt", 4),
    commentOn("a.txt", 4, 3),
    commentOn("a.txt", 4, 1),
    commentOn("a.txt", 5),
    commentOn("a.txt", 6, 4),
    commentOn("a.txt", 6, 5),
    commentOn("a.txt", 6),
  ];

  expect(sentOf(comments, diffs, added("a.txt"))).toStrictEqual([
    [
      "uncommitted",
      null,
      [
        "a.txt new 4 Lines 1–4: Why?",
        "a.txt new 5 Why?",
        "a.txt new 6 Lines 4–6: Why?",
        "a.txt new 6 Lines 5–6: Why?",
      ],
    ],
    [
      "base",
      "origin/main",
      ["a.txt new 3 Why?", "a.txt new 3 Lines 2–3: Why?", "a.txt new 5 Why?"],
    ],
  ]);
});

test("a comment on a line the branch added that the uncommitted changes remove is sent as of those", () => {
  const diffs = readOf(
    { index: lines, worktree: ["one", "two", "four", "five", "six"] },
    { unstaged: [hunkOf(1, 1, [" one", " two", "-three", " four", " five", " six"])] },
  );

  const removed = { ...commentOn("a.txt", 3), side: "old" } as const;

  expect(sentOf([removed], diffs, added("a.txt"))).toStrictEqual([
    ["uncommitted", null, ["a.txt old 3 Why?"]],
  ]);
});

test("a comment is sent as of the uncommitted changes where the branch was read as another HEAD than theirs has it, or they have no lines of HEAD's", () => {
  const branch = added("a.txt");
  const comments = [commentOn("a.txt", 3)];
  const moved = [...lines.slice(0, 5), "changed"];
  const now = readOf({ index: moved, worktree: moved });

  expect(sentOf(comments, now, branch)).toStrictEqual([
    ["uncommitted", null, ["a.txt new 3 Why?"]],
  ]);
  expect(sentOf(comments, withoutHead, branch)).toStrictEqual([
    ["uncommitted", null, ["a.txt new 3 Why?"]],
  ]);
});

test("a comment on a file whose uncommitted diffs can't be read isn't sent, though the branch can be", () => {
  expect(
    reviewOf("/repository", [commentOn("a.txt", 3)], vi.fn<() => undefined>(), added("a.txt")),
  ).toStrictEqual({ attachments: [], sent: [], unsent: ["unread"] });
});
