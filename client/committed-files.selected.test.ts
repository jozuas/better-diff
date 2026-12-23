import { expect, test } from "vitest";

import { comparedCommit, comparisonOf, selectedCommit } from "../test/compared";
import { narrowingRead, selectedRead, selectionGone } from "./committed-files";
import type { Narrowing } from "./committed-files";

const head = "aaaa1111";
const base = "bbbb2222";
const commit = selectedCommit({ hash: "a1b2c3d4e5f6", short: "a1b2c3d", parent: "9f8e7d6c5b4a" });

const since = {
  reviewed: { tree: "7777aaaa", sent: 1_700_000_000_000 },
  from: "1111eeee",
  now: "8888bbbb",
};

const all: Narrowing = { kind: "all" };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };
const noBase = { base: null, mergeBase: null, ahead: 0, behind: 0 };

test.each([
  ["nothing, with none selected", undefined, { commit: null, since }, all],
  ["nothing, with no commit to read", undefined, { commit, since: undefined }, all],
  ["all that's new on the base", "newOnBase", { commit: null, since }, { kind: "newOnBase" }],
  [
    "the commit selected, as read",
    { group: "commits", hash: commit.hash },
    { commit, since },
    { kind: "commit", group: "commits", commit },
  ],
  [
    "the commit selected in what's new on the base",
    { group: "newOnBase", hash: commit.hash },
    { commit, since: null },
    { kind: "commit", group: "newOnBase", commit },
  ],
  [
    "nothing, once the commit's group no longer lists it",
    { group: "commits", hash: commit.hash },
    { commit: null, since },
    all,
  ],
  [
    "the changes since the last review, as read",
    "sinceReview",
    { commit: undefined, since },
    { kind: "sinceReview", ...since },
  ],
  [
    "nothing, with no worktree reviewed to read what changed since from",
    "sinceReview",
    { commit, since: null },
    all,
  ],
] as const)("the committed files are narrowed to %s", (_, narrowed, selected, narrowing) => {
  expect(narrowingRead(narrowed, selected)).toStrictEqual(narrowing);
});

test.each([
  ["a commit is", { group: "commits", hash: commit.hash }, { commit: undefined, since }],
  ["none is", undefined, { commit: undefined, since }],
  ["the changes since the last review are", "sinceReview", { commit: null, since: undefined }],
] as const)(
  "what narrows the committed files is unknown until what's selected is read, where %s",
  (_, narrowed, selected) => {
    expect(narrowingRead(narrowed, selected)).toBeUndefined();
  },
);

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
  ["while what changed since the last review shows", comparisonOf(), "sinceReview"],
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
  [
    true,
    "a commit its group no longer lists",
    { commit: null, since },
    { group: "commits", hash: "1234" },
  ],
  [false, "a commit its group lists", { commit, since: null }, { group: "commits", hash: "1234" }],
  [
    false,
    "a commit not read yet",
    { commit: undefined, since: null },
    { group: "newOnBase", hash: "1234" },
  ],
  [false, "no commit", { commit: null, since: null }, undefined],
  [false, "all that's new on the base", { commit: null, since: null }, "newOnBase"],
  [
    true,
    "the changes since the last review, with no worktree reviewed",
    { commit, since: null },
    "sinceReview",
  ],
  [
    false,
    "the changes since the last review, of a worktree reviewed",
    { commit: null, since },
    "sinceReview",
  ],
  [
    false,
    "the changes since the last review, not read yet",
    { commit: null, since: undefined },
    "sinceReview",
  ],
] as const)("it's %j that the selection is gone, of %s", (gone, _, selected, narrowed) => {
  expect(selectionGone(selected, narrowed)).toBe(gone);
});
