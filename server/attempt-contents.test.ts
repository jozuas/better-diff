import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  anyMade,
  attemptId,
  elsewhere,
  hasComments,
  madeAmong,
  partlyPosted,
  reviewOf,
  saidTo,
} from "../test/attempts";
import { hasNothingElse, isReady, postedIn, reviewMadeBy } from "./attempt-contents";
import type { ViewerReview } from "./github-reviews";
import { markerOf } from "./review-marker";

type Change = (review: ViewerReview) => ViewerReview;

// What can become of the review as it pends, whether it's still ready to be submitted, and whether it's
// still all the attempt's, to delete.
test.each<[string, Change, boolean, boolean]>([
  ["nothing's become of it", (review) => review, true, true],
  ["it's submitted", (review) => ({ ...review, state: "COMMENTED" }), false, true],
  [
    "a comment's deleted",
    ({ comments, ...review }) => ({ ...review, comments: comments.slice(1) }),
    false,
    true,
  ],
  [
    "a comment's added",
    ({ comments, ...review }) => ({ ...review, comments: [...comments, elsewhere] }),
    false,
    false,
  ],
  [
    "a reply's added",
    ({ comments, ...review }) => ({ ...review, comments: [...comments, saidTo("Mine")] }),
    false,
    false,
  ],
  ["its text's changed", (review) => ({ ...review, body: "Mine" }), false, false],
  ["it's another attempt's", (review) => ({ ...review, body: markerOf("2b") }), false, false],
])(
  "a review an attempt made is ready to be submitted with just what that posts, and is its to delete with nothing else, where %s",
  (_, change, isStillReady, isItsOwn) => {
    fc.assert(
      fc.property(anyMade.filter(hasComments), (made) => {
        const review = change(reviewOf(made));

        expect(isReady(review, attemptId, made.attempt)).toBe(isStillReady);
        expect(hasNothingElse(review, attemptId, made.attempt)).toBe(isItsOwn);
      }),
    );
  },
);

test("the review an attempt made is the first since that has its mark, or where none does, that was posted on its commit with any of its threads", () => {
  fc.assert(
    fc.property(madeAmong, ({ reviews, attempt, its }) => {
      expect(reviewMadeBy(reviews, attemptId, attempt)).toBe(its);
    }),
  );
});

test("what was posted of an attempt is what its review still says of it", () => {
  fc.assert(
    fc.property(partlyPosted, ({ attempt, review, posted }) => {
      expect(postedIn(review, attempt)).toStrictEqual(posted);
    }),
  );
});
