import { expect, test } from "vitest";

import { comparedWith, comparisonOf, feature, readCompared } from "../test/compared";
import {
  committedSince,
  firstCommitted,
  placeholderOf,
  seenAnew,
  selectionOf,
  selectionToKeep,
  tabShown,
  uncommittedListed,
  uncommittedOpen,
} from "./compared-model";
import type { Selected } from "./tab-state";

const nothing = { modified: [], untracked: [], staged: [] };
const onlyUntracked = { modified: [], untracked: ["u"], staged: [] };
const hidden = { filter: "", collapsed: [] };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };

// What's compared of HEAD without a commit, as in a new repository.
const withoutCommit = readCompared({
  comparison: { isPending: false, data: comparisonOf({ worktree: unborn, mergeBase: null }) },
});

// What's compared where the comparison can't be read.
const failed = readCompared({ comparison: { isPending: false, data: undefined } });

// What's compared with another head than the worktree.
const otherHead = readCompared({
  comparison: { isPending: false, data: comparisonOf({ head: feature }) },
});

test.each<[string, Parameters<typeof comparedWith>, string]>([
  [
    "to open a file, with uncommitted changes selected",
    [onlyUntracked, [], "uncommitted"],
    "Select a file to see its changes.",
  ],
  [
    "no changes, with neither uncommitted nor committed ones",
    [nothing, [], "uncommitted"],
    "No changes",
  ],
  [
    "no uncommitted changes, with committed ones",
    [nothing, ["a"], "uncommitted"],
    "No uncommitted changes",
  ],
  [
    "to open a file, with committed changes selected and uncommitted ones",
    [onlyUntracked, ["a"], "commits"],
    "Select a file to see its changes.",
  ],
])("the view says %s, while nothing's open", (_, given, said) => {
  expect(placeholderOf(comparedWith(...given))).toBe(said);
});

test.each([
  [
    "no changes, with none uncommitted",
    { modified: [], untracked: [], staged: [], head: "aaaa1111" },
    "No changes",
  ],
  [
    "to open a file, with some uncommitted",
    { modified: ["m"], untracked: [], staged: [], head: "aaaa1111" },
    "Select a file to see its changes.",
  ],
])(
  "where the comparison can't be read, the view says %s, while nothing's open",
  (_, changes, said) => {
    expect(
      placeholderOf(readCompared({ changes, comparison: { isPending: false, data: undefined } })),
    ).toBe(said);
  },
);

test("the view says nothing until what's compared is read", () => {
  expect(placeholderOf()).toBe("");
});

test("selecting the uncommitted changes again opens what was open in them while they list it, or else the first file they list", () => {
  const compared = readCompared({ selected: "commits" });

  expect(uncommittedOpen(compared, hidden, { group: "staged", path: "s" })).toStrictEqual({
    group: "staged",
    path: "s",
  });
  expect(uncommittedOpen(compared, hidden, { group: "staged", path: "gone" })).toStrictEqual({
    group: "modified",
    path: "m",
  });
  expect(uncommittedOpen(compared, { filter: "u", collapsed: [] })).toStrictEqual({
    group: "untracked",
    path: "u",
  });
  expect(uncommittedOpen(compared, hidden, { group: "committed", path: "both" })).toStrictEqual({
    group: "modified",
    path: "m",
  });
  expect(uncommittedOpen(undefined, hidden, { group: "staged", path: "s" })).toBeUndefined();
});

test("selecting the uncommitted changes again opens none while there are none, never a committed file", () => {
  const compared = comparedWith(nothing, ["a"], "commits");

  expect(uncommittedOpen(compared, hidden, { group: "committed", path: "a" })).toBeUndefined();
  expect(uncommittedOpen(compared, hidden)).toBeUndefined();
});

test("the first committed file is the first the sidebar would list of all the branch's, never an uncommitted one, with what it hides hidden, and none while it hides them all", () => {
  const compared = readCompared({ selected: "uncommitted" });

  expect(firstCommitted(compared, hidden)).toStrictEqual({
    group: "committed",
    path: "src/Login.ts",
  });
  expect(firstCommitted(compared, { filter: "bo", collapsed: [] })).toStrictEqual({
    group: "committed",
    path: "both",
  });
  expect(firstCommitted(compared, { filter: "", collapsed: ["committed"] })).toBeUndefined();
  expect(firstCommitted(failed, hidden)).toBeUndefined();
  expect(firstCommitted(undefined, hidden)).toBeUndefined();
});

test.each([
  ["while the head is the worktree, with a commit", readCompared(), "commits"],
  ["with another head", otherHead, "commits"],
  ["not while HEAD has no commit", withoutCommit, undefined],
  ["not where the comparison can't be read", failed, undefined],
  ["not until what's compared is read", undefined, undefined],
] as const)("the sidebar has its tabs %s", (_, compared, shown) => {
  expect(tabShown(compared, "commits")).toBe(shown);
});

test.each([
  ["while the head is the worktree, a partly staged file counted once", readCompared(), 4],
  ["while there are none", comparedWith(nothing, [], "uncommitted"), 0],
  ["not with another head", otherHead, undefined],
  ["not where the comparison can't be read", failed, undefined],
  ["not until what's compared is read", undefined, undefined],
] as const)(
  "the Commits tab has the uncommitted changes' row, with how many files they change, %s",
  (_, compared, count) => {
    expect(uncommittedListed(compared)).toBe(count);
  },
);

test("what's selected is what the tab keeps until what it compares is read, and then what the comparison leaves selected", () => {
  expect(selectionOf()).toBeUndefined();
  expect(selectionOf(undefined, "commits")).toBe("commits");
  expect(selectionOf(readCompared())).toBe("uncommitted");
  expect(selectionOf(otherHead, "uncommitted")).toBe("commits");
});

test.each<[string, Parameters<typeof selectionToKeep>, Selected | undefined]>([
  ["what a tab starts with", [readCompared(), undefined], "uncommitted"],
  [
    "what a tab starts with, though the comparison can't be read",
    [failed, undefined],
    "uncommitted",
  ],
  [
    "COMMITS's heading in place of the uncommitted changes of another head",
    [otherHead, "uncommitted"],
    "commits",
  ],
  ["the uncommitted changes, while HEAD has no commit", [withoutCommit, "commits"], "uncommitted"],
  ["nothing else, where it keeps what's selected", [readCompared(), "newOnBase"], undefined],
  ["nothing else, where the comparison can't be read", [failed, "commits"], undefined],
  ["nothing, until what's compared is read", [undefined, undefined], undefined],
])("the tab is to keep %s", (_, given, kept) => {
  expect(selectionToKeep(...given)).toBe(kept);
});

const seenAt = { head: "aaaa1111", uncommitted: true };

test("the worktree is seen anew as what's compared is first read, or read of another HEAD, or with nothing uncommitted", () => {
  const compared = readCompared();
  const clean = comparedWith(nothing, [], "uncommitted");

  expect(seenAnew(compared)).toStrictEqual(seenAt);
  expect(seenAnew(compared, { head: "bbbb2222", uncommitted: true })).toStrictEqual(seenAt);
  expect(seenAnew(clean, seenAt)).toStrictEqual({ head: "aaaa1111", uncommitted: false });
});

test("the worktree isn't seen anew as it was seen, nor until what's compared is read, nor with another head", () => {
  expect(seenAnew(readCompared(), seenAt)).toBeUndefined();
  expect(seenAnew()).toBeUndefined();
  expect(seenAnew(otherHead)).toBeUndefined();
});

const moved = {
  before: { head: "bbbb2222", uncommitted: true },
  seen: { head: "aaaa1111", uncommitted: false },
};

test("the heading of COMMITS is selected in place of the uncommitted changes once HEAD moves and leaves nothing uncommitted, where the branch has commits", () => {
  expect(committedSince(readCompared(), moved, "uncommitted")).toBe(true);
});

test.each<[string, Parameters<typeof committedSince>]>([
  ["something else is selected", [readCompared(), moved, "newOnBase"]],
  [
    "the branch has no commits",
    [
      readCompared({ comparison: { isPending: false, data: comparisonOf({ ahead: 0 }) } }),
      moved,
      "uncommitted",
    ],
  ],
  [
    "HEAD stays",
    [readCompared(), { ...moved, before: { head: "aaaa1111", uncommitted: true } }, "uncommitted"],
  ],
  ["the comparison can't be read", [failed, moved, "uncommitted"]],
  ["what's compared isn't read", [undefined, moved, "uncommitted"]],
])("the uncommitted changes stay selected where %s", (_, given) => {
  expect(committedSince(...given)).toBe(false);
});
