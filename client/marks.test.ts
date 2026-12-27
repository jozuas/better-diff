import { expect, test } from "vitest";

import { fileGroups } from "./groups";
import {
  countSaid,
  headingLabel,
  isMarked,
  lapsedFiles,
  lapsedSaid,
  markedFiles,
  markingText,
  reviewedAs,
} from "./marks";
import type { Marked, MarkedFiles, Reviewed } from "./marks";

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

const everywhere = { markedVersion: "head" } as const;

// What's lapsed of the files, by group, where the committed ones can be marked, or where they can't.
function lapsedOf(
  read: Parameters<typeof lapsedFiles>[0],
  committed: Parameters<typeof markedFiles>[1] = everywhere,
) {
  return listed(lapsedFiles(read, markedFiles(read, committed)));
}

test("a file marked has changed since once it's in no version as it was marked", () => {
  const read = {
    marked: { worktree: ["edited since staged"], index: ["staged"], head: ["committed"] },
    asked: ["edited since staged", "staged", "committed", "changed"],
    marks: ["edited since staged", "staged", "committed", "changed"].map((path) => ({ path })),
    marking: [],
  };

  expect(lapsedOf(read)).toStrictEqual({
    modified: ["changed"],
    untracked: ["changed"],
    staged: ["changed"],
    committed: ["changed"],
  });
  expect(listed(lapsedFiles(read, { modified: new Set() }))).toStrictEqual({
    modified: ["changed"],
    untracked: undefined,
    staged: undefined,
    committed: undefined,
  });
});

const changed = { marked: nothing, asked: ["a"], marks: [{ path: "a" }], marking: [] };

test.each([
  ["before the files marked are read", { ...changed, marked: [nothing][1] }],
  ["once it's unmarked", { ...changed, marks: [] }],
  ["while it's being marked again", { ...changed, marking: [{ group: "staged", path: "a" }] }],
  ["marked since the files marked were read", { ...changed, asked: [] }],
] as const)("no file has changed since it was marked %s", (_, read) => {
  expect(lapsedOf(changed)).toHaveProperty("modified", ["a"]);
  expect(lapsedOf(read)).toStrictEqual({
    modified: [],
    untracked: [],
    staged: [],
    committed: [],
  });
});

test("a file that has changed since it was marked says so, and no other says anything", () => {
  expect(([undefined, "unmarked", "reviewed", "changed"] as const).map(lapsedSaid)).toStrictEqual([
    undefined,
    undefined,
    undefined,
    "Changed since you reviewed it",
  ]);
});

test("a file is reviewed, changed since it was, or neither, if it can be marked", () => {
  const marks = {
    marked: { modified: new Set(["a"]), staged: new Set<string>() },
    lapsed: { modified: new Set(["b", "repository"]), staged: new Set(["a"]) },
  };

  expect(
    (["a", "b", "c"] as const).map((path) => reviewedAs(marks, { group: "modified", path })),
  ).toStrictEqual(["reviewed", "changed", "unmarked"]);
  expect(reviewedAs(marks, { group: "staged", path: "a" }, "text")).toBe("changed");
  expect(reviewedAs(marks, { group: "committed", path: "a" })).toBeUndefined();
  expect(
    reviewedAs(marks, { group: "modified", path: "repository" }, "repository"),
  ).toBeUndefined();
});

test("files that are all marked are unmarked by V, as it says before it does it, and others marked", () => {
  const marked = { modified: new Set(["a", "b"]) };

  expect(markingText(marked, "modified", ["a"])).toBe("Unmark");
  expect(markingText(marked, "modified", ["a", "b"])).toBe("Unmark");
  expect(markingText(marked, "modified", ["a", "c"])).toBe("Reviewed");
  expect(markingText(marked, "staged", ["a"])).toBe("Reviewed");
});

test("a group says how many of the files that can be marked are, once one is, or was before it changed", () => {
  const counted: (Reviewed | undefined)[][] = [
    [],
    [undefined],
    ["unmarked", "unmarked"],
    ["unmarked", undefined, "reviewed", "changed"],
    ["reviewed"],
    ["changed", "unmarked"],
  ];

  expect(counted.map(countSaid)).toStrictEqual([
    undefined,
    undefined,
    undefined,
    "1 of 3 reviewed",
    "1 of 1 reviewed",
    "0 of 2 reviewed",
  ]);
});

test("a group's heading says how many of its files are marked, where it says", () => {
  expect(headingLabel("STAGED FILES (2)")).toBe("STAGED FILES (2)");
  expect(headingLabel("STAGED FILES (2)", "1 of 2 reviewed")).toBe(
    "STAGED FILES (2), 1 of 2 reviewed",
  );
});
