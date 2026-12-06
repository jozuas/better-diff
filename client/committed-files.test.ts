import { expect, test } from "vitest";

import {
  committedFile,
  comparedCommit,
  comparisonOf,
  feature,
  mergeBase,
  selectedCommit,
} from "../test/compared";
import {
  betweenRead,
  committedOf,
  narrowingRead,
  selectedRead,
  selectionGone,
  viewShows,
} from "./committed-files";
import type { Narrowing } from "./committed-files";

const head = "aaaa1111";
const base = "bbbb2222";
const commit = selectedCommit({ hash: "a1b2c3d4e5f6", short: "a1b2c3d", parent: "9f8e7d6c5b4a" });
const all: Narrowing = { kind: "all" };
const newOnBase: Narrowing = { kind: "newOnBase" };
const inCommit: Narrowing = { kind: "commit", group: "commits", commit };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };
const noBase = { base: null, mergeBase: null, ahead: 0, behind: 0 };

test.each([
  ["nothing, with none selected", undefined, null, all],
  ["nothing, with no commit to read", undefined, commit, all],
  ["all that's new on the base", "newOnBase", null, newOnBase],
  ["the commit selected, as read", { group: "commits", hash: commit.hash }, commit, inCommit],
  [
    "the commit selected in what's new on the base",
    { group: "newOnBase", hash: commit.hash },
    commit,
    { kind: "commit", group: "newOnBase", commit },
  ],
  [
    "nothing, once the commit's group no longer lists it",
    { group: "commits", hash: commit.hash },
    null,
    all,
  ],
] as const)("the committed files are narrowed to %s", (_, narrowed, selected, narrowing) => {
  expect(narrowingRead(narrowed, selected)).toStrictEqual(narrowing);
});

test.each([
  ["a commit is selected", { group: "commits", hash: commit.hash }, undefined],
  ["none is selected", undefined, undefined],
] as const)(
  "what narrows the committed files is unknown until the commit selected is read, where %s",
  (_, narrowed, selected) => {
    expect(narrowingRead(narrowed, selected)).toBeUndefined();
  },
);

test.each([
  ["COMMITTED FILES", all],
  ["FILES NEW ON BASE", newOnBase],
  ["FILES IN a1b2c3d", inCommit],
])("the committed files are called %s", (title, narrowing) => {
  expect(committedOf(comparisonOf(), narrowing, [])).toHaveProperty("title", title);
});

test.each([
  ["all the head's commits", all, "commits"],
  ["all that's new on the base", newOnBase, "newOnBase"],
  ["the commit selected in its group", inCommit, { group: "commits", hash: commit.hash }],
  [
    "the commit selected in what's new on the base",
    { kind: "commit", group: "newOnBase", commit },
    { group: "newOnBase", hash: commit.hash },
  ],
] as const)("the committed files are the files of %s", (_, narrowing, selected) => {
  expect(committedOf(comparisonOf(), narrowing, []).selected).toStrictEqual(selected);
});

test("a view of the worktree's groups shows the uncommitted changes, and of the committed files, what they're the files of, once they're read", () => {
  const committed = committedOf(comparisonOf(), inCommit, []);

  for (const group of ["modified", "untracked", "staged"] as const) {
    expect([viewShows(group, committed), viewShows(group)]).toStrictEqual([
      "uncommitted",
      "uncommitted",
    ]);
  }

  expect(viewShows("committed", committed)).toStrictEqual({
    group: "commits",
    hash: commit.hash,
  });
  expect(viewShows("committed")).toBeUndefined();
});

test.each([
  ["No commits since origin/main", all, { ahead: 0 }],
  ["No changes", all, { behind: 0 }],
  ["No new commits on origin/main", newOnBase, { behind: 0 }],
  ["No changes", newOnBase, { ahead: 0 }],
  ["No base branch", all, noBase],
  ["No base branch", newOnBase, noBase],
  ["No common history", all, { mergeBase: null }],
  ["No common history", newOnBase, { mergeBase: null }],
  ["No changes", inCommit, noBase],
  ["No changes", inCommit, { mergeBase: null }],
])("the committed files' view says %j while it lists none of %j", (empty, narrowing, given) => {
  expect(committedOf(comparisonOf(given), narrowing, [])).toHaveProperty("empty", empty);
});

test.each([
  [
    "from where the comparison starts to the worktree's HEAD",
    all,
    {},
    { from: mergeBase, to: head },
  ],
  [
    "from where the comparison starts to the head picked",
    all,
    { head: feature },
    { from: mergeBase, to: "dddd4444" },
  ],
  [
    "from where the comparison starts to the base, for what's new on it",
    newOnBase,
    { head: feature },
    { from: mergeBase, to: base },
  ],
  [
    "from a commit's first parent to it",
    inCommit,
    noBase,
    { from: "9f8e7d6c5b4a", to: "a1b2c3d4e5f6" },
  ],
  [
    "from no commit to one without a parent",
    { kind: "commit", group: "newOnBase", commit: selectedCommit({ hash: "0123", parent: null }) },
    {},
    { from: null, to: "0123" },
  ],
] as const)("the committed files' diffs go %s", (_, narrowing, given, between) => {
  expect(committedOf(comparisonOf(given), narrowing, []).between).toStrictEqual(between);
  expect(betweenRead(comparisonOf(given), narrowing)).toStrictEqual(between);
});

test.each([
  ["without a base", all, noBase],
  ["without a base, for what's new on it", newOnBase, { base: null }],
  ["without common history", all, { mergeBase: null }],
  ["without common history, for what's new on the base", newOnBase, { mergeBase: null }],
  ["while the head has no commit", all, { worktree: unborn }],
  [
    "while the base has no commit, for what's new on it",
    newOnBase,
    { base: { name: "main", ref: "refs/heads/main", commit: null } },
  ],
])("the committed files' diffs go between nothing %s", (_, narrowing, given) => {
  expect(committedOf(comparisonOf(given), narrowing, []).between).toBeUndefined();
  expect(betweenRead(comparisonOf(given), narrowing)).toBeUndefined();
});

test.each([
  ["the comparison is read", undefined, all],
  ["what narrows them is known", comparisonOf(), undefined],
])("nothing is read of the committed files until %s", (_, comparison, narrowing) => {
  expect(betweenRead(comparison, narrowing)).toBeUndefined();
});

test("the committed files are those listed, with the commit selected, if one is", () => {
  const files = [committedFile("a"), { path: "b", renamedFrom: "c", submodule: false }];

  expect(committedOf(comparisonOf(), inCommit, files)).toStrictEqual({
    title: "FILES IN a1b2c3d",
    empty: "No changes",
    range: undefined,
    between: { from: "9f8e7d6c5b4a", to: "a1b2c3d4e5f6" },
    view: '["commit","a1b2c3d4e5f6"]',
    commentable: false,
    files,
    commit,
    selected: { group: "commits", hash: "a1b2c3d4e5f6" },
  });
  expect(committedOf(comparisonOf(), all, files)).toMatchObject({ files, commit: undefined });
  expect(committedOf(comparisonOf(), newOnBase, files).commit).toBeUndefined();
});

// The commit HEAD is at, selected among the branch's commits.
const atHead: Narrowing = {
  kind: "commit",
  group: "commits",
  commit: selectedCommit({ hash: head, short: "aaaa111", parent: "9f8e7d6c5b4a" }),
};

test.each([
  ["the worktree, whose lines can be commented on", comparisonOf(), true],
  ["another branch, which takes no comments", comparisonOf({ head: feature }), false],
  [
    "a commit, though it's the one HEAD is at",
    comparisonOf({ head: comparedCommit("aaaa1111") }),
    false,
  ],
])(
  "the committed files' diffs that go to the commit HEAD is at are read with how the review numbers their lines only while the head is the worktree: %s",
  (_, comparison, commentable) => {
    expect(committedOf(comparison, all, []).commentable).toBe(commentable);
    expect(committedOf(comparison, atHead, []).commentable).toBe(commentable);
  },
);

test.each([
  ["a commit HEAD isn't at", inCommit],
  ["what's new on the base", newOnBase],
  ["a commit new on the base", { kind: "commit", group: "newOnBase", commit } as const],
])(
  "the committed files' diffs that go to %s aren't read with how the review numbers their lines, as none of them can be commented on",
  (_, narrowing) => {
    expect(committedOf(comparisonOf(), narrowing, []).commentable).toBe(false);
  },
);

test("the committed files' diffs go to nothing HEAD is at where they go between nothing, and aren't read with how the review numbers their lines", () => {
  expect(committedOf(comparisonOf(noBase), all, []).commentable).toBe(false);
});

test.each([
  [
    "among those the head has that the base hasn't",
    comparisonOf(),
    { group: "commits", hash: "1234" },
    { hash: "1234", to: head, not: base },
  ],
  [
    "among those new on the base",
    comparisonOf(),
    { group: "newOnBase", hash: "1234" },
    { hash: "1234", to: base, not: head },
  ],
  [
    "among the head's newest",
    comparisonOf({ ahead: 0 }),
    { group: "commits", hash: "1234" },
    { hash: "1234", to: head, not: null },
  ],
  [
    "among those of a commit picked as the head",
    comparisonOf({ head: comparedCommit("5678") }),
    { group: "commits", hash: "1234" },
    { hash: "1234", to: "5678", not: base },
  ],
] as const)("the commit selected is read %s", (_, comparison, narrowed, read) => {
  expect(selectedRead(comparison, narrowed)).toStrictEqual(read);
});

test.each([
  ["while none is selected", comparisonOf(), undefined],
  ["while all that's new on the base shows", comparisonOf(), "newOnBase"],
  ["until the comparison is read", undefined, { group: "commits", hash: "1234" }],
  [
    "while its group lists none, without a base",
    comparisonOf(noBase),
    { group: "newOnBase", hash: "1234" },
  ],
  [
    "while the head has no commit",
    comparisonOf({ worktree: unborn }),
    { group: "commits", hash: "1234" },
  ],
] as const)("no commit selected is read %s", (_, comparison, narrowed) => {
  expect(selectedRead(comparison, narrowed)).toBeUndefined();
});

test.each([
  [true, "a commit its group no longer lists", null, { group: "commits", hash: "1234" }],
  [false, "a commit its group lists", commit, { group: "commits", hash: "1234" }],
  [false, "a commit not read yet", undefined, { group: "newOnBase", hash: "1234" }],
  [false, "no commit", null, undefined],
  [false, "all that's new on the base", null, "newOnBase"],
] as const)("it's %j that the selection is gone, of %s", (gone, _, selected, narrowed) => {
  expect(selectionGone(selected, narrowed)).toBe(gone);
});
