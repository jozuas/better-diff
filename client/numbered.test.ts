import type { RpcOutput } from "@getpaseo/plugin";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { committedFiles, comparisonOf } from "../test/compared";
import { committedOf } from "./committed-files";
import type { Between } from "./committed-files";
import { numberedDiff, numberedDiffs, numberedSince, numberedVersion } from "./numbered";
import type { Numbered } from "./numbered";

type Diff = RpcOutput<typeof diffRpc>;

const diff: Diff = {
  version: "version",
  kind: "text",
  added: 0,
  removed: 0,
  hunks: [],
  contents: [],
  newLines: 0,
};

const numbered: Numbered = [
  ["a.txt", { path: "a.txt", staged: [], unstaged: [] }],
  ["b.txt", { path: "renamed.txt", unstaged: [] }],
];

test("a committed diff has how the review numbers the lines of the file at its path, where it numbers them", () => {
  expect(numberedDiff(diff, "b.txt", numbered)).toStrictEqual({
    ...diff,
    review: { path: "renamed.txt", unstaged: [] },
  });
  expect(numberedDiff(diff, "a.txt", numbered).review).toStrictEqual({
    path: "a.txt",
    staged: [],
    unstaged: [],
  });
});

test("a committed diff whose file's lines the review doesn't number stays as it is", () => {
  expect(numberedDiff(diff, "c.txt", numbered)).toBe(diff);
  expect(numberedDiff(diff, "a.txt", [])).toBe(diff);
});

test("a file changed since the last review has how the review numbers the lines of the file it was then, by the path it's listed at, where the uncommitted changes have it at that path", () => {
  const review = { path: "new.txt", staged: [], unstaged: [] };

  const listed = { renamedFrom: null, submodule: false };

  const files = [
    { ...listed, path: "same.txt" },
    { ...listed, path: "new.txt", renamedFrom: "old.txt" },
    { ...listed, path: "elsewhere.txt" },
    { ...listed, path: "unread.txt" },
  ];

  expect(
    numberedSince(files, [
      ["old.txt", review],
      ["new.txt", { ...review, unstaged: [{ oldStart: 1, newStart: 1, lines: [] }] }],
      ["same.txt", { ...review, path: "same.txt" }],
      ["elsewhere.txt", { ...review, path: "moved.txt" }],
    ]),
  ).toStrictEqual([
    ["same.txt", { ...review, path: "same.txt" }],
    ["new.txt", review],
  ]);
});

test("each of the committed diffs read together has how the review numbers its file's lines, but for those it doesn't number, and those that couldn't be read", () => {
  const failed = { path: "a.txt", error: "git diff failed" };
  const unnumbered = { ...diff, path: "c.txt" };

  expect(
    numberedDiffs({ files: [failed, { ...diff, path: "b.txt" }, unnumbered] }, numbered).files,
  ).toStrictEqual([
    failed,
    { ...diff, path: "b.txt", review: { path: "renamed.txt", unstaged: [] } },
    unnumbered,
  ]);
});

// The committed files, as far as what their diffs go between, and whether they can be commented on.
function committedBetween(between: Between | undefined, commentable: boolean) {
  return { ...committedOf(comparisonOf(), { kind: "all" }, committedFiles), between, commentable };
}

test("the committed files' diffs that can be commented on have the lines of the commit they go to numbered, those since the last review those of the worktree reviewed, in the merge base too, if there's one, and others none", () => {
  const between = { from: "aaaa", to: "bbbb" };
  const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };
  const since = { ...committedBetween(between, false), reviewed };
  const older = { older: true, files: committedFiles };

  expect(numberedVersion(committedBetween(between, true), "cccc")).toStrictEqual({
    asked: { to: "bbbb" },
    older: false,
    files: committedFiles,
  });
  expect(numberedVersion(since)).toStrictEqual({ asked: { to: "aaaa" }, ...older });
  expect(numberedVersion(since, "cccc")).toStrictEqual({
    asked: { to: "aaaa", base: "cccc" },
    ...older,
  });
  expect(
    [
      undefined,
      committedBetween(undefined, true),
      committedBetween(between, false),
      { ...since, between: { ...between, from: null } },
      { ...since, between: undefined },
    ].map((each) => numberedVersion(each, "cccc")),
  ).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
});
