import { expect, test } from "vitest";

import type { NumberedLine } from "./lines";
import { fileOf, fileShowing, openFileOf } from "./review-list";
import type { ListedComment, Placed } from "./review-list";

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

const line: NumberedLine = {
  kind: "added",
  text: "",
  newline: true,
  runs: [],
  oldNumber: undefined,
  newNumber: 1,
};

// A comment on the file at the path, with where its line is in the file's diffs.
function on(path: string, placed: Placed): ListedComment {
  const target = { path, side: "new", line: 1 } as const;

  return { comment: { ...target, id: 1, body: "" }, target, placed, committed: false };
}

test("the file that shows a comment is the one whose diff has its line, as a group lists it, and none where neither diff has it, or no group lists it", () => {
  const staged = on("s.txt", { line, diff: "staged" });

  expect(fileOf(staged)).toStrictEqual({ diff: "staged", path: "s.txt" });
  expect(fileOf(on("s.txt", "unread"))).toBeUndefined();
  expect([
    fileShowing(staged, partly),
    fileShowing(on("s.txt", { line, diff: "unstaged" }), partly),
    fileShowing(on("s.txt", "gone"), partly),
    fileShowing(on("x.txt", { line, diff: "staged" }), partly),
  ]).toStrictEqual([
    { group: "staged", path: "s.txt" },
    { group: "committed", path: "s.txt" },
    undefined,
    undefined,
  ]);
});
