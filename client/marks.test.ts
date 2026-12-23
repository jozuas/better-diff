import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { fileGroups } from "./groups";
import { headingLabel, isMarked, markedCount, markedFiles } from "./marks";
import type { Marked, MarkedFiles } from "./marks";

const nothing: Marked = { worktree: [], index: [], head: [] };

// The files marked, as read, each still marked, with none being marked.
function readAs(marked: Marked) {
  const paths = [...marked.worktree, ...marked.index, ...marked.head];

  return { marked, marks: paths.map((path) => ({ path })), marking: [] };
}

// The files marked in each group, sorted.
function listed(marked: MarkedFiles) {
  return Object.fromEntries(
    fileGroups.map((group) => [group, marked[group] && [...marked[group]].toSorted()]),
  );
}

const each = readAs({ worktree: ["in worktree"], index: ["in index"], head: ["in HEAD"] });

test.each([
  ["HEAD", "head", ["in HEAD"]],
  ["the worktree", "worktree", ["in worktree"]],
  ["neither, where none can be marked", undefined, undefined],
] as const)(
  "each group's files are marked as the version their diffs go to has them, and the committed files as %s does",
  (_, markedVersion, committed) => {
    expect(listed(markedFiles(each, { markedVersion }))).toStrictEqual({
      modified: ["in worktree"],
      untracked: ["in worktree"],
      staged: ["in index"],
      committed,
    });
  },
);

test("none of the committed files can be marked until they're read", () => {
  expect(markedFiles(each, [{ markedVersion: "head" as const }][1]).committed).toBeUndefined();
});

test("no file is marked until those marked are read, though each can be", () => {
  const files = markedFiles(
    { marked: [nothing][1], marks: [{ path: "a" }], marking: [] },
    { markedVersion: "head" },
  );

  expect(listed(files)).toStrictEqual({ modified: [], untracked: [], staged: [], committed: [] });
  expect(isMarked(files, { group: "staged", path: "a" })).toBe(false);
});

test("a file unmarked since the files marked were read isn't marked", () => {
  const marked = { worktree: ["a", "b"], index: ["a", "b"], head: ["a", "b"] };
  const files = { marked, marks: [{ path: "b" }], marking: [] };

  expect(listed(markedFiles(files, { markedVersion: "head" }))).toStrictEqual({
    modified: ["b"],
    untracked: ["b"],
    staged: ["b"],
    committed: ["b"],
  });
});

test("a file being marked is marked at once, in its group alone, and only where it can be", () => {
  const marking = [
    { group: "modified", path: "m" },
    { group: "untracked", path: "u" },
    { group: "staged", path: "a" },
    { group: "committed", path: "b" },
  ] as const;

  const files = { marked: nothing, marks: [], marking };

  expect(listed(markedFiles(files, { markedVersion: "worktree" }))).toStrictEqual({
    modified: ["m"],
    untracked: ["u"],
    staged: ["a"],
    committed: ["b"],
  });
  expect(markedFiles(files, { markedVersion: undefined }).committed).toBeUndefined();
});

const files: MarkedFiles = { modified: new Set(["a", "b"]), staged: new Set() };

test("a file is marked, or isn't, if its group's can be", () => {
  expect(isMarked(files, { group: "modified", path: "a" }, "text")).toBe(true);
  expect(isMarked(files, { group: "modified", path: "c" }, "submodule")).toBe(false);
  expect(isMarked(files, { group: "staged", path: "a" })).toBe(false);
  expect(isMarked(files, { group: "committed", path: "a" }, "text")).toBeUndefined();
});

test.each(["submodule files", "repository"] as const)(
  "a file whose diff is of a %s can't be marked",
  (kind) => {
    expect(isMarked(files, { group: "modified", path: "a" }, kind)).toBeUndefined();
  },
);

test("the files marked are counted of those at the paths, in their group", () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(filePath).chain((paths) => fc.tuple(fc.shuffledSubarray(paths), fc.nat())),
      fc.uniqueArray(filePath),
      ([marked, seed], others) => {
        const unmarked = others.filter((path) => !marked.includes(path));
        const cut = seed % (unmarked.length + 1);
        const paths = [...unmarked.slice(0, cut), ...marked, ...unmarked.slice(cut)];

        expect(markedCount({ staged: new Set(marked) }, "staged", paths)).toBe(marked.length);
        expect(markedCount({ staged: new Set(marked) }, "staged", unmarked)).toBe(0);
        expect(markedCount({ staged: new Set(marked) }, "committed", paths)).toBe(0);
      },
    ),
  );
});

test("a group's heading says how many of its files are marked, once any are", () => {
  expect(headingLabel("STAGED FILES (2)", 0)).toBe("STAGED FILES (2)");
  expect(headingLabel("STAGED FILES (2)", 1)).toBe("STAGED FILES (2), 1 reviewed");
});
