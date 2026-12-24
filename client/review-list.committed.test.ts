import { expect, test } from "vitest";

import type { NumberedLine } from "./lines";
import { fileShowing, openFileOf } from "./review-list";

const partly = {
  modified: ["m.txt"],
  untracked: [],
  staged: ["s.txt"],
  committed: ["c.txt", "m.txt", "s.txt"],
};

test("a comment's file that none of the worktree's groups lists for its diff, as one without uncommitted changes, opens from the branch's committed files, where it's one of them", () => {
  expect(openFileOf({ diff: "unstaged", path: "c.txt" }, partly)).toStrictEqual({
    group: "committed",
    path: "c.txt",
  });
  expect(openFileOf({ diff: "unstaged", path: "s.txt" }, partly)).toStrictEqual({
    group: "committed",
    path: "s.txt",
  });
  expect(openFileOf({ diff: "unstaged", path: "x.txt" }, partly)).toBeUndefined();
});

test("a comment's file opens from the worktree's group that lists it rather than from the branch's committed files, which list it too", () => {
  expect(openFileOf({ diff: "unstaged", path: "m.txt" }, partly)).toStrictEqual({
    group: "modified",
    path: "m.txt",
  });
  expect(openFileOf({ diff: "staged", path: "s.txt" }, partly)).toStrictEqual({
    group: "staged",
    path: "s.txt",
  });
});

test("the file that shows a comment is the one whose diff has its line, as a group lists it, and none where neither diff has it, or no group lists it", () => {
  const line: NumberedLine = {
    kind: "added",
    text: "",
    newline: true,
    runs: [],
    oldNumber: undefined,
    newNumber: 1,
  };

  const target = { path: "s.txt", side: "new", line: 1 } as const;
  const comment = { ...target, id: 1, body: "" };

  expect(fileShowing({ comment, target, placed: { line, diff: "staged" } }, partly)).toStrictEqual({
    group: "staged",
    path: "s.txt",
  });
  expect(
    fileShowing({ comment, target, placed: { line, diff: "unstaged" } }, partly),
  ).toStrictEqual({ group: "committed", path: "s.txt" });
  expect(fileShowing({ comment, target, placed: "gone" }, partly)).toBeUndefined();
  expect(
    fileShowing(
      { comment: { ...comment, path: "x.txt" }, target, placed: { line, diff: "staged" } },
      partly,
    ),
  ).toBeUndefined();
});
