import { expect, test } from "vitest";

import {
  committedFile,
  comparedCommit,
  comparisonOf,
  feature,
  fixLogin,
  mergeBase,
  originMain,
  selectedCommit,
  selectedRange,
  sinceSent,
} from "../test/compared";
import { betweenRead, committedOf, viewShows } from "./committed-files";
import type { Narrowing } from "./committed-files";

const head = "aaaa1111";
const base = "bbbb2222";
const commit = selectedCommit({ hash: "a1b2c3d4e5f6", short: "a1b2c3d", parent: "9f8e7d6c5b4a" });
const all: Narrowing = { kind: "all" };
const newOnBase: Narrowing = { kind: "newOnBase" };
const inCommit: Narrowing = { kind: "commit", group: "commits", commit };
const commits = selectedRange();

const inRange: Narrowing = {
  kind: "range",
  selected: { group: "commits", anchor: commits.newer.hash, reached: commits.older.hash },
  commits,
};

const since = sinceSent;

const sinceReview: Narrowing = { kind: "sinceReview", ...since };

const sinceThreads: Narrowing = {
  ...sinceReview,
  reviewed: { ...since.reviewed, how: "threads" },
};

const unborn = { name: "new", ref: "refs/heads/new", commit: null };
const noBase = { base: null, mergeBase: null, ahead: 0, behind: 0 };

const swapped = {
  base: fixLogin,
  head: originMain,
  picked: { base: "worktree", head: "default" },
};

test.each([
  ["COMMITTED FILES", all],
  ["FILES NEW ON BASE", newOnBase],
  ["FILES IN a1b2c3d", inCommit],
  ["FILES IN 3 COMMITS", inRange],
  ["SINCE LAST REVIEW", sinceReview],
  ["SINCE LAST SENT", sinceThreads],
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
  [
    "the range of commits selected",
    inRange,
    { group: "commits", anchor: commits.newer.hash, reached: commits.older.hash },
  ],
  ["the changes since the last review", sinceReview, "sinceReview"],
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
  ["No changes", inRange, noBase],
  ["No changes since the last review", sinceReview, noBase],
  ["No changes since the last review", sinceReview, {}],
  ["No changes since threads were last sent", sinceThreads, {}],
  ["Swapped: origin/main since fix-login. R swaps back.", all, { ...swapped, ahead: 0 }],
  ["Swapped: origin/main since fix-login. R swaps back.", newOnBase, swapped],
  ["No common history", all, { ...swapped, mergeBase: null }],
  ["No changes", inCommit, swapped],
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
  [
    "from the first parent of a range's oldest commit to its newest",
    inRange,
    noBase,
    { from: "0000ffff0000", to: "3333cccc4444" },
  ],
  [
    "from no commit to the newest of a range whose oldest has no parent",
    { ...inRange, commits: selectedRange({ parent: null }) },
    {},
    { from: null, to: "3333cccc4444" },
  ],
  [
    "from the worktree as it was reviewed, or as its files were marked since, to the worktree as it is",
    sinceReview,
    noBase,
    { from: "1111eeee", to: "8888bbbb" },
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
    branch: undefined,
    between: { from: "9f8e7d6c5b4a", to: "a1b2c3d4e5f6" },
    view: '["commit","a1b2c3d4e5f6"]',
    commentable: true,
    markedVersion: undefined,
    files,
    commit,
    commits: undefined,
    reviewed: undefined,
    selected: { group: "commits", hash: "a1b2c3d4e5f6" },
  });
  expect(committedOf(comparisonOf(), all, files)).toMatchObject({ files, commit: undefined });
  expect(committedOf(comparisonOf(), newOnBase, files).commit).toBeUndefined();
});

test("the committed files are those listed, with the commits of the range selected, if one is", () => {
  const files = [committedFile("a")];

  expect(committedOf(comparisonOf(), inRange, files)).toMatchObject({
    files,
    commit: undefined,
    commits,
  });
  expect(committedOf(comparisonOf(), inCommit, files).commits).toBeUndefined();
});

test("the files changed since the last review are those listed, with the worktree reviewed", () => {
  const files = [committedFile("a")];

  expect(committedOf(comparisonOf(), sinceReview, files)).toMatchObject({
    files,
    commit: undefined,
    reviewed: since.reviewed,
  });
  expect(committedOf(comparisonOf(), all, files).reviewed).toBeUndefined();
});

test("all that the branch checked out adds to its base is told of, by the base and how many commits it is, though it has none", () => {
  expect(
    [
      comparisonOf(),
      comparisonOf({ ahead: 1 }),
      comparisonOf({ ahead: 0 }),
      comparisonOf(noBase),
    ].map((comparison) => committedOf(comparison, all, []).branch),
  ).toStrictEqual([
    { base: "origin/main", commits: "2 commits", between: { from: mergeBase, to: head } },
    { base: "origin/main", commits: "1 commit", between: { from: mergeBase, to: head } },
    { base: "origin/main", commits: "0 commits", between: { from: mergeBase, to: head } },
    { base: undefined, commits: "0 commits", between: undefined },
  ]);
});

test("nothing's told of all that the branch checked out adds to its base while something else is selected, or another head", () => {
  expect([
    ...[newOnBase, inCommit, inRange, sinceReview].map(
      (narrowing) => committedOf(comparisonOf(), narrowing, []).branch,
    ),
    committedOf(comparisonOf({ head: feature }), all, []).branch,
  ]).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
});

// The commit HEAD is at, selected among the branch's commits.
const atHead: Narrowing = {
  kind: "commit",
  group: "commits",
  commit: selectedCommit({ hash: head, short: "aaaa111", parent: "9f8e7d6c5b4a" }),
};

// A range of the branch's commits to the one HEAD is at.
const toHead: Narrowing = {
  ...inRange,
  commits: selectedRange({ newer: { hash: head, short: "aaaa111" } }),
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
  "the diffs of all the head's commits, and of one of them selected, or a range of them, HEAD at it or its newest or a later one, are read with how the review numbers their lines only while the head is the worktree: %s",
  (_, comparison, commentable) => {
    expect(
      [all, atHead, inCommit, toHead, inRange].map(
        (narrowing) => committedOf(comparison, narrowing, []).commentable,
      ),
    ).toStrictEqual(Array.from({ length: 5 }, () => commentable));
  },
);

test.each([
  ["what's new on the base", newOnBase],
  ["a commit new on the base", { kind: "commit", group: "newOnBase", commit } as const],
  [
    "the newest of a range of commits new on the base",
    { ...inRange, selected: { ...inRange.selected, group: "newOnBase" } } as const,
  ],
  ["the worktree, since the last review", sinceReview],
])(
  "the committed files' diffs that go to %s aren't read with how the review numbers their lines",
  (_, narrowing) => {
    expect(committedOf(comparisonOf(), narrowing, []).commentable).toBe(false);
  },
);

test.each([
  ["as HEAD has them, of all the head's commits", "head", all, {}],
  ["as the worktree has them, of what changed since the last review", "worktree", sinceReview, {}],
  ["nowhere, of a commit", undefined, inCommit, {}],
  ["nowhere, of the commit HEAD is at", undefined, atHead, {}],
  ["nowhere, of a range of commits to the one HEAD is at", undefined, toHead, {}],
  ["nowhere, of what's new on the base", undefined, newOnBase, {}],
  ["nowhere, of another branch", undefined, all, { head: feature }],
  ["nowhere, of a commit picked as the head", undefined, all, { head: comparedCommit(head) }],
])("the committed files can be marked as reviewed %s", (_, version, narrowing, given) => {
  expect(committedOf(comparisonOf(given), narrowing, []).markedVersion).toBe(version);
});
