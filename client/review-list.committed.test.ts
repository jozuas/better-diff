import { expect, test } from "vitest";

import { mergeBase } from "../test/merge-base";
import type { NumberedLine } from "./lines";
import { fileOf, fileShowing, openFileOf } from "./review-list";
import type { ListedComment } from "./review-list";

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

test("a comment on a line the uncommitted changes have opens its file wherever the branch's committed files go from", () => {
  const from = mergeBase.commit;

  expect(openFileOf({ diff: "staged", path: "s.txt" }, { ...partly, from })).toStrictEqual({
    group: "staged",
    path: "s.txt",
  });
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
function on(path: string, placed: ListedComment["placed"]): ListedComment {
  const target = { path, side: "new", line: 1 } as const;

  return {
    comment: { ...target, id: 1, body: "" },
    target,
    placed,
    text: "",
    order: 1,
    base: null,
    change: undefined,
  };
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

test("the file of a comment on a line of the merge base opens from the committed files whose diffs go from there, and from none of the worktree's groups, nor from committed files whose diffs go from elsewhere", () => {
  const placed = { line, diff: "committed", from: mergeBase.commit } as const;
  const onBase = on("m.txt", placed);
  const inBranch = { group: "committed", path: "m.txt" };

  expect(fileOf(onBase)).toStrictEqual({
    diff: "committed",
    from: mergeBase.commit,
    path: "m.txt",
  });
  expect([
    fileShowing(onBase, { ...partly, from: mergeBase.commit }),
    fileShowing(on("x.txt", placed), { ...partly, from: mergeBase.commit }),
    fileShowing(onBase, { ...partly, from: "ffff6666" }),
    fileShowing(onBase, { ...partly, from: null }),
    fileShowing(onBase, partly),
  ]).toStrictEqual([inBranch, undefined, undefined, undefined, undefined]);
});
