import { expect, test } from "vitest";

import { committedFile, comparisonOf, feature } from "../test/compared";
import {
  lastSentOf,
  sinceReviewIn,
  sinceReviewRead,
  sinceReviewRow,
  treeReviewed,
} from "./since-review";

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };
const trees = { from: "1111eeee", now: "8888bbbb" };
const failed = new Error("git failed");
const nothing = { isPending: false, data: null, error: null };
const pending = { isPending: true, data: undefined, error: null };
const read = { isPending: false, data: { reviewed, ...trees }, error: null };

test("the tree of the worktree reviewed is known once there's one", () => {
  expect([treeReviewed(reviewed), treeReviewed("none"), treeReviewed()]).toStrictEqual([
    "7777aaaa",
    undefined,
    undefined,
  ]);
});

test("the worktree reviewed is told apart as one that threads were sent of", () => {
  expect([
    lastSentOf({ ...reviewed, of: "threads" }),
    lastSentOf(reviewed),
    lastSentOf("none"),
    lastSentOf(),
  ]).toStrictEqual(["threads", undefined, undefined, undefined]);
});

test.each([
  ["read, once the worktree is", reviewed, trees, null, read],
  ["still read once the worktree can't be read again", reviewed, trees, failed, read],
  ["none, with no worktree reviewed", "none", undefined, null, nothing],
  ["none, with the worktree reviewed no longer kept", reviewed, null, null, nothing],
  [
    "pending, until it's known whether a worktree was reviewed",
    undefined,
    undefined,
    null,
    pending,
  ],
  ["pending, until that's known, whatever's read of the worktree", undefined, trees, null, pending],
  ["pending, until the worktree is read", reviewed, undefined, null, pending],
  [
    "failed to read, where the worktree can't be",
    reviewed,
    undefined,
    failed,
    { isPending: false, data: undefined, error: failed },
  ],
] as const)("the changes since the last review are %s", (_, of, between, error, since) => {
  expect(sinceReviewRead(of, between, error)).toStrictEqual(since);
});

test("the changes since the last review are the worktree's, and there are none with another head", () => {
  expect(sinceReviewIn(undefined, read)).toBe(read);
  expect(sinceReviewIn(comparisonOf(), read)).toBe(read);
  expect(sinceReviewIn(comparisonOf({ head: feature }), read)).toStrictEqual(nothing);
});

test.each([
  [
    "says how many files changed",
    read.data,
    [committedFile("a"), committedFile("b")],
    { count: 2 },
  ],
  ["says none did", read.data, [], { count: 0 }],
  ["isn't there, with no worktree reviewed", null, undefined, { count: undefined }],
  ["isn't known until the files are listed", read.data, undefined, undefined],
  ["isn't known until the changes are read", undefined, [], undefined],
] as const)("the row of the changes since the last review %s", (_, since, files, row) => {
  expect(sinceReviewRow(since, files)).toStrictEqual(row);
});
