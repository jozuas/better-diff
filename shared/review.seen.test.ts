import * as fc from "fast-check";
import { expect, test } from "vitest";

import { reviewChange } from "../test/comments";
import { seenThread } from "../test/review-parts";
import { changedBy, noReview, review } from "./review";
import type { ReviewChange, SeenThread } from "./review";

function seeing(threads: readonly SeenThread[]): ReviewChange[] {
  return threads.map((thread) => ({ kind: "seen", thread }));
}

test("each resolved thread the viewer's been on is kept once, as it was the last time, the latest last", () => {
  fc.assert(
    fc.property(fc.array(seenThread, { minLength: 1, maxLength: 8 }), (threads) => {
      const { seen = [] } = changedBy(noReview, seeing(threads));
      const last = new Map(threads.map((each) => [each.thread, each]));

      expect(seen).toHaveLength(last.size);
      expect(new Map(seen.map((each) => [each.thread, each]))).toStrictEqual(last);

      const at = seen.map((each) => threads.findLastIndex(({ thread }) => thread === each.thread));

      expect(at).toStrictEqual(at.toSorted((one, other) => one - other));
    }),
  );
});

test("a workspace keeps the 200 threads the viewer's been on last", () => {
  const threads = Array.from({ length: 201 }, (_, at) => ({ thread: `t${at}`, last: "c1" }));

  expect(changedBy(noReview, seeing(threads)).seen).toStrictEqual(threads.slice(1));
});

test("the threads the viewer's been on stay so, whatever else of the review changes, as once it's sent, and what's kept without any is read as it was", () => {
  const others = reviewChange.filter(({ kind }) => kind !== "seen");

  fc.assert(
    fc.property(fc.array(seenThread, { maxLength: 4 }), fc.array(others), (threads, changes) => {
      const before = changedBy(noReview, seeing(threads));
      const after = changedBy(before, changes);

      expect(after.seen).toStrictEqual(before.seen);
      expect(review.parse(after)).toStrictEqual(after);
      expect("seen" in after).toBe(threads.length > 0);
    }),
  );
});
