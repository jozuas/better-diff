import * as fc from "fast-check";
import { expect, test } from "vitest";

import { asideMessage, lateMessage } from "../test/aside";
import { commentBody, reviewComments } from "../test/comments";
import { lastReviews } from "../test/review-parts";
import { review as earlierSchema } from "../test/review-schema-75321cb";
import { besideKey, laterReview, reviewKey, unfinishedKey, whoseKey } from "../test/review-writes";
import {
  isUnreadable,
  keeping,
  keptIn,
  pendingIn,
  reviewsIn,
  sameReviews,
  toldIn,
} from "./kept-review";
import type { Kept } from "./kept-review";
import { noReview } from "./review";
import type { ReviewComment } from "./review";
import { finishedOf } from "./unfinished";

// The messages beside a review's own, each there once, where there are any.
const besideMessages = fc.record(
  {
    aside: fc.uniqueArray(asideMessage, { selector: fc.stringify, minLength: 1, maxLength: 3 }),
    late: fc.uniqueArray(lateMessage, { selector: fc.stringify, minLength: 1, maxLength: 3 }),
  },
  { requiredKeys: [], noNullPrototype: true },
);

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
  expect(reviewsIn(later)).toStrictEqual({});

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

test("a review is read as it's kept, its unfinished comments among the others, each with the pull request it's for, and the messages beside its own, unless any is another version's that can't be read", () => {
  fc.assert(
    fc.property(reviewComments, commentBody, besideMessages, (comments, message, beside) => {
      const now: Kept = {
        review: { ...noReview, comments, message, ...beside },
        taken: [["a", 2]],
      };

      expect(keptIn(keeping(now))).toStrictEqual(now);
      expect(pendingIn(keeping(now))).toBe(comments.length);
    }),
  );

  expect(isUnreadable({ [unfinishedKey]: laterReview.review.comments })).toBe(true);
  expect(isUnreadable({ [besideKey]: { late: ["Hm"] } })).toBe(true);
  expect(isUnreadable({ [whoseKey]: [[2, 12]] })).toBe(true);
});

test("a version of the plugin that can't tell unfinished comments from the others reads only the others, and leaves them as they are as it changes the review", () => {
  fc.assert(
    fc.property(reviewComments, commentBody, (comments, message) => {
      const metadata = keeping({ review: { ...noReview, comments }, taken: [] });
      const { comments: read, marks } = earlierSchema.parse(metadata[reviewKey].review);

      const changed = {
        ...metadata,
        [reviewKey]: { review: { comments: [], message, marks }, taken: [] },
      };

      expect(read.map(({ id }) => id)).toStrictEqual(finishedOf(comments).map(({ id }) => id));
      expect(toldIn(changed, "a")?.review).toStrictEqual({
        ...noReview,
        comments: comments.filter(({ unfinished }) => unfinished === true),
        message,
      });
    }),
  );
});

test("a version of the plugin that doesn't know which pull request a comment is for leaves that as it is as it changes the review, and one that it adds is for none", () => {
  const its = "https://github.com/octo/sample/pull/12";

  const comments = [
    { ...comment, pullRequest: its },
    { ...comment, id: 3 },
  ];

  const metadata = keeping({ review: { ...noReview, comments }, taken: [] });
  const { comments: read, marks } = earlierSchema.parse(metadata[reviewKey].review);
  const [first, ...others] = read;

  const now = [{ ...comment, ...first, body: "How?" }, ...others, { ...comment, id: 4 }];

  expect(
    toldIn(
      { ...metadata, [reviewKey]: { review: { comments: now, message: "", marks }, taken: [] } },
      "a",
    )?.review.comments,
  ).toStrictEqual([
    { ...comment, body: "How?", pullRequest: its },
    { ...comment, id: 3 },
    { ...comment, id: 4 },
  ]);
});

test("a version of the plugin that knows of no messages beside the review's leaves them as they are as it changes the review", () => {
  const aside = [{ to: 12, text: "Hm" }];
  const late = [{ text: "Thanks." }];
  const metadata = keeping({ review: { ...noReview, message: "Fix.", aside, late }, taken: [] });
  const { comments, marks } = earlierSchema.parse(metadata[reviewKey].review);

  expect(
    toldIn(
      { ...metadata, [reviewKey]: { review: { comments, message: "", marks }, taken: [] } },
      "a",
    )?.review,
  ).toStrictEqual({ ...noReview, aside, late });
});

test("the messages set aside in the review itself, as they once were, are read with those beside it, each once", () => {
  const aside = [{ to: 12, text: "Hm" }];

  const metadata = {
    [reviewKey]: { review: { ...noReview, aside }, taken: [] },
    [besideKey]: { aside: [...aside, { to: 13, text: "Fix." }] },
  };

  expect(toldIn({ [reviewKey]: metadata[reviewKey] }, "a")?.review).toStrictEqual({
    ...noReview,
    aside,
  });
  expect(toldIn(metadata, "a")?.review).toStrictEqual({
    ...noReview,
    aside: [...aside, { to: 13, text: "Fix." }],
  });
  expect(toldIn({ [besideKey]: { late: [{ text: "Hm" }] } }, "a")?.review).toStrictEqual({
    ...noReview,
    late: [{ text: "Hm" }],
  });
});

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };

test("the worktrees last reviewed from a workspace are those its metadata keeps with the review, by the branches, and the one it kept without one", () => {
  const ofThreads = { ...reviewed, of: "threads" };
  const kept = { reviewed: ofThreads, reviewedOn: { "refs/heads/fix-login": reviewed } };

  expect(
    reviewsIn({
      "better-diff.review": { review: { comments: [comment], message: "", ...kept }, taken: [] },
    }),
  ).toStrictEqual(kept);
});

test("no worktree was reviewed from a workspace whose metadata keeps no review, or one from before any was sent", () => {
  expect([
    reviewsIn(),
    reviewsIn({}),
    reviewsIn({
      "better-diff.review": { review: { comments: [comment], message: "" }, taken: [] },
    }),
  ]).toStrictEqual([{}, {}, {}]);
});

test("the worktrees reviewed are the same as read again where each is of the same tree, sent at the same time from the same branch, or where there's none", () => {
  const last = fc.option(lastReviews);

  fc.assert(
    fc.property(last, last, (one, other) => {
      expect(sameReviews(one, structuredClone(one))).toBe(true);
      expect(sameReviews(one, other)).toBe(fc.stringify(one) === fc.stringify(other));
    }),
  );
});
