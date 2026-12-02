import { expect, test } from "vitest";

import { openFileOf } from "./review-list";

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
