import { expect, test } from "vitest";

import { committedFile, comparisonOf, feature, reviewSent, sinceSent } from "../test/compared";
import type { ReviewMade } from "./review-starts";
import {
  lastSince,
  sinceReviewIn,
  sinceReviewRead,
  sinceReviewRow,
  treeReviewed,
} from "./since-review";

const trees = { start: 0, kept: "7777aaaa", from: "1111eeee", now: "8888bbbb" };
const failed = new Error("git failed");
const nothing = { isPending: false, data: null, error: null };
const pending = { isPending: true, data: undefined, error: null };
const read = { isPending: false, data: sinceSent, error: null };

const posted: ReviewMade = {
  how: "approved",
  at: 1_600_000_000_000,
  start: { review: "PRR_1", commit: "5555eeee", base: "2222bbbb", head: "3333cccc" },
};

const reviews = [reviewSent, posted];

test("the tree of the worktree reviewed is known once there's one", () => {
  expect([
    treeReviewed({ tree: "7777aaaa", sent: 1 }),
    treeReviewed("none"),
    treeReviewed(),
  ]).toStrictEqual(["7777aaaa", undefined, undefined]);
});

test("which review the changes since are of is the one they're read from, or until they are, the first they could be", () => {
  expect([
    lastSince([posted, reviewSent], read),
    lastSince([posted, reviewSent], { isPending: true, data: undefined, error: null }),
    lastSince([posted, reviewSent], { isPending: false, data: null, error: null }),
    lastSince([], { isPending: true, data: undefined, error: null }),
    lastSince(undefined, { isPending: true, data: undefined, error: null }),
  ]).toStrictEqual(["review", "approved", "approved", undefined, undefined]);
});

test.each([
  ["read, once they are", reviews, trees, null, read],
  [
    "those since the review they could be read from",
    reviews,
    { ...trees, start: 1 },
    null,
    { ...read, data: { ...sinceSent, reviewed: posted } },
  ],
  ["still read once they can't be read again", reviews, trees, failed, read],
  ["none, with nothing reviewed", [], undefined, null, nothing],
  ["none, where they can't be read from any of the reviews", reviews, null, null, nothing],
  ["pending, until it's known what was reviewed", undefined, undefined, null, pending],
  ["pending, until that's known, whatever's read of others", undefined, trees, null, pending],
  ["pending, until they're read", reviews, undefined, null, pending],
  [
    "failed to read, where they can't be",
    reviews,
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
  ["isn't there, with nothing reviewed", null, undefined, { count: undefined }],
  ["isn't known until the files are listed", read.data, undefined, undefined],
  ["isn't known until the changes are read", undefined, [], undefined],
] as const)("the row of the changes since the last review %s", (_, since, files, row) => {
  expect(sinceReviewRow(since, files)).toStrictEqual(row);
});
