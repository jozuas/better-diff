import type { RpcOutput } from "@getpaseo/plugin";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { numberedDiff, numberedDiffs } from "./numbered";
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
