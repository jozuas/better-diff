import * as fc from "fast-check";
import { expect, test } from "vitest";

import { reviewedWorktree } from "../test/review-parts";
import { laterReview, reviewKey } from "../test/review-writes";
import { isUnreadable, pendingIn, reviewedIn, sameReviewed, toldIn } from "./kept-review";
import { noReview } from "./review";
import type { ReviewComment } from "./review";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

test("a workspace whose metadata keeps no review the plugin can read has no comments pending, whatever other plugins keep there", () => {
  expect(pendingIn({})).toBe(0);
  expect(pendingIn({ other: { comments: [comment] } })).toBe(0);
  expect(pendingIn({ [reviewKey]: laterReview, other: { kept: true } })).toBe(0);
});

test("a review another version keeps that this one can't read isn't told of as none, as where the workspace keeps none", () => {
  const later = { [reviewKey]: laterReview };

  expect(isUnreadable(later)).toBe(true);
  expect(toldIn(later, "later")).toBeUndefined();
  expect(reviewedIn(later)).toBe("none");

  for (const none of [{}, { other: laterReview }]) {
    expect(isUnreadable(none)).toBe(false);
    expect(toldIn(none, "later")).toStrictEqual({ taken: 0, review: noReview });
  }
});

test("a workspace whose metadata keeps a review has its comments pending, whatever other plugins keep there", () => {
  expect(
    pendingIn({
      "better-diff.review": {
        review: { comments: [comment, { ...comment, id: 3 }], message: "" },
        taken: [["a", 2]],
      },
      other: { kept: true },
    }),
  ).toBe(2);
});

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };

test("the worktree last reviewed from a workspace is the one its metadata keeps with the review", () => {
  expect(
    reviewedIn({
      "better-diff.review": { review: { comments: [], message: "", reviewed }, taken: [] },
    }),
  ).toStrictEqual(reviewed);
});

test("the worktree reviewed is of threads sent, where its metadata says so", () => {
  const ofThreads = { ...reviewed, of: "threads" };

  expect(
    reviewedIn({
      "better-diff.review": {
        review: { comments: [], message: "", reviewed: ofThreads },
        taken: [],
      },
    }),
  ).toStrictEqual(ofThreads);
});

test("no worktree was reviewed from a workspace whose metadata keeps no review, or one from before any was sent", () => {
  expect([
    reviewedIn(),
    reviewedIn({}),
    reviewedIn({
      "better-diff.review": { review: { comments: [comment], message: "" }, taken: [] },
    }),
  ]).toStrictEqual(["none", "none", "none"]);
});

test("the worktree reviewed is the same as read again where it's of the same tree, sent at the same time, or where neither is any", () => {
  const last = fc.oneof(reviewedWorktree, fc.constantFrom("none" as const, null));

  fc.assert(
    fc.property(last, last, (one, other) => {
      expect(sameReviewed(one, structuredClone(one))).toBe(true);
      expect(sameReviewed(one, other)).toBe(fc.stringify(one) === fc.stringify(other));
    }),
  );
});
