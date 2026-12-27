import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullReview } from "../shared/pull-threads";
import { pullReview, pullReviews } from "../test/pull-reviews";
import { reviewersOf, reviewShown, verdictSaid } from "./reviewers";

test("a reviewer who only commented is listed only where a review of theirs says something, and any other always is", () => {
  fc.assert(
    fc.property(pullReviews, (reviews) => {
      const verdicts = reviews.filter(({ verdict }) => verdict !== "commented");
      const saying = [...verdicts, ...reviews.filter(({ body }) => body.trim() !== "")];

      expect(new Set(reviewersOf(reviews).map(({ author }) => author))).toStrictEqual(
        new Set(saying.map(({ author }) => author)),
      );
    }),
  );
});

test("a reviewer who only commented is listed with their latest review that says something", () => {
  const said = pullReview({ verdict: "commented", submitted: 1 });
  const silent = pullReview({ id: "r2", verdict: "commented", submitted: 2, body: "\n" });

  expect(reviewersOf([said, silent])).toStrictEqual([said]);
});

test.each<[PullReview["verdict"], string, string]>([
  ["approved", "grace approved", "You approved"],
  ["changesRequested", "grace requested changes", "You requested changes"],
  ["commented", "grace commented", "You commented"],
  ["dismissed", "grace's review was dismissed", "Your review was dismissed"],
])("a review whose verdict is %s says %j, and one's own, %j", (verdict, theirs, own) => {
  function said(viewer: string): string {
    const { who, said: did } = verdictSaid({ author: "grace", verdict }, viewer);

    return `${who} ${did}`;
  }

  expect([said("ada"), said("grace")]).toStrictEqual([theirs, own]);
});

test("a review of an account that's gone is ghost's", () => {
  expect(verdictSaid({ author: null, verdict: "approved" }, "ada")).toStrictEqual({
    who: "ghost",
    said: "approved",
  });
});

test("a review's row says how its message starts, as text, which it unfolds from, and one without a message unfolds nothing", () => {
  const review = pullReview({ body: "**Two** `blockers`.\n\nThe rest is optional." });
  const start = "Two blockers. The rest is optional.";

  const shown = {
    who: "grace",
    said: "requested changes",
    start,
    says: `grace requested changes: ${start}`,
  };

  expect(reviewShown(review, "ada", false)).toStrictEqual({ ...shown, unfolded: false });
  expect(reviewShown(review, "ada", true)).toStrictEqual({ ...shown, unfolded: true });
  expect(reviewShown({ ...review, body: "" }, "grace", true)).toStrictEqual({
    who: "You",
    said: "requested changes",
    start: "",
    says: "You requested changes",
    unfolded: undefined,
  });
});
