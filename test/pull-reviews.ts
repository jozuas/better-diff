import * as fc from "fast-check";

import type { PullReview } from "../shared/pull-threads";
import { commentBody } from "./comments";

// A review by grace, which requests changes, and says why, but for what's given.
export function pullReview(given: Partial<PullReview> = {}): PullReview {
  return {
    id: "r1",
    author: "grace",
    verdict: "changesRequested",
    body: "Not yet.",
    submitted: 0,
    url: "https://github.com/octo/sample/pull/12#pullrequestreview-1",
    commit: null,
    ...given,
  };
}

const review: fc.Arbitrary<PullReview> = fc
  .record({
    id: fc.constantFrom("r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"),
    // Few, so that someone often has several, and one of an account that's gone.
    author: fc.constantFrom("ada", "grace", null),
    verdict: fc.constantFrom<PullReview["verdict"][]>(
      "approved",
      "changesRequested",
      "commented",
      "dismissed",
    ),
    body: fc.oneof(fc.constantFrom("", " \r\n"), commentBody),
    submitted: fc.integer({ min: 0, max: 100 }),
  })
  .map(pullReview);

// Reviews of a pull request, each with an ID of its own, and submitted at a time of its own.
export const pullReviews = fc
  .uniqueArray(review, { selector: ({ id }) => id, maxLength: 8 })
  .map((reviews) => reviews.map((each, at) => ({ ...each, submitted: each.submitted * 10 + at })));
