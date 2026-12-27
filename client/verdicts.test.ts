import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullReview } from "../shared/pull-threads";
import { pullReview, pullReviews } from "../test/pull-reviews";
import { standing } from "./verdicts";

// What each reviewer's reviews come to, as they're submitted one after another: a verdict takes the place
// of what was there, and mere comments only that of others.
function submitted(reviews: readonly PullReview[]): Map<string | null, PullReview> {
  const said = new Map<string | null, PullReview>();

  for (const review of reviews.toSorted((one, other) => one.submitted - other.submitted)) {
    const before = said.get(review.author)?.verdict ?? "commented";

    if (review.verdict !== "commented" || before === "commented") {
      said.set(review.author, review);
    }
  }

  return said;
}

test("each reviewer stands at their latest verdict, or having given none, at their latest comments, in whichever order GitHub gives the reviews", () => {
  fc.assert(
    fc.property(pullReviews, (reviews) => {
      const stands = standing(reviews);

      expect(new Map(stands.map((review) => [review.author, review]))).toStrictEqual(
        new Map(submitted(reviews)),
      );
      expect(stands).toHaveLength(submitted(reviews).size);
    }),
  );
});

test("those who request changes come first, and then the others, each the latest first", () => {
  fc.assert(
    fc.property(pullReviews, (reviews) => {
      const stands = standing(reviews);
      const requested = stands.filter(({ verdict }) => verdict === "changesRequested");
      const others = stands.filter(({ verdict }) => verdict !== "changesRequested");

      expect(stands).toStrictEqual([...requested, ...others]);

      for (const each of [requested, others]) {
        expect(each.map((review) => review.submitted)).toStrictEqual(
          each.map((review) => review.submitted).toSorted((one, other) => other - one),
        );
      }
    }),
  );
});

test("of two reviews submitted at once, the one GitHub gives last stands", () => {
  const first = pullReview({ verdict: "approved" });
  const second = pullReview({ id: "r2" });

  expect(standing([first, second])).toStrictEqual([second]);
});
