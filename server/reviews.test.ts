import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keeping, toldIn } from "../shared/kept-review";
import { changedBy, noReview } from "../shared/review";
import { reviewChange } from "../test/comments";
import { reviewHost } from "../test/review-host";
import {
  added,
  change,
  comment,
  hostWith,
  inTurn,
  keptReview,
  laterReview,
  reviewKey,
  typed,
} from "../test/review-writes";
import { reviewsKept } from "./reviews";

// Two views' writes, in the order they reach the server, each view's numbered in turn.
const writes = fc
  .array(fc.tuple(fc.constantFrom("a", "b"), fc.array(reviewChange, { maxLength: 3 })), {
    maxLength: 6,
  })
  .map((sent) => {
    const numbers = new Map<string, number>();

    return sent.map(([writer, changes]) => {
      const write = (numbers.get(writer) ?? 0) + 1;

      numbers.set(writer, write);

      return { writer, write, changes };
    });
  });

test("the server makes the changes of the writes that reach it, in the order they reach it, whichever view they're from, and the workspace keeps the review", async () => {
  await fc.assert(
    fc.asyncProperty(writes, async (sent) => {
      const host = hostWith();
      const reviews = reviewsKept();

      const expected = changedBy(
        noReview,
        sent.flatMap(({ changes }) => changes),
      );

      await Promise.all(
        sent.map(async (write) => {
          await change(reviews, host, write);
        }),
      );

      expect(keptReview(host)).toStrictEqual(expected);
    }),
  );
});

test("a view reads from the workspace how many of its own writes it keeps, and none of other views' writes, though the server started again since", async () => {
  const host = hostWith();

  await change(reviewsKept(), host, { writer: "a", write: 2, changes: [added] });
  await change(reviewsKept(), host, { writer: "b", write: 4, changes: [typed("Fix.")] });

  const review = { ...noReview, comments: [comment], message: "Fix." };

  expect(toldIn(host.metadata("w"), "a")).toStrictEqual({ taken: 2, review });
  expect(toldIn(host.metadata("w"), "c")).toStrictEqual({ taken: 0, review });
});

test("a review another version keeps that this one can't read stays as it is, and refuses changes, reading it again each time, until the workspace keeps one that can be read", async () => {
  const host = reviewHost();
  const reviews = reviewsKept();

  host.add("w", { [reviewKey]: laterReview });

  await inTurn([1, 2], async (reads) => {
    await expect(
      change(reviews, host, { writer: "a", write: 1, changes: [added] }),
    ).rejects.toThrow("Another version of Better Diff keeps the review of workspace w.");
    expect(host.reads()).toBe(reads);
    expect(host.metadata("w")).toStrictEqual({ [reviewKey]: laterReview });
  });

  host.add("w", keeping({ review: { ...noReview, message: "Fix." }, taken: [["later", 3]] }));
  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(keptReview(host)).toStrictEqual({ ...noReview, comments: [comment], message: "Fix." });
});

test("other plugins' keys stay as they are, and a review with nothing left is kept, with the writes made in it", async () => {
  const host = reviewHost();

  host.add("w", { other: { kept: true } });

  const reviews = reviewsKept();

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(host.metadata("w")).toStrictEqual({
    [reviewKey]: { review: { ...noReview, comments: [comment] }, taken: [["a", 1]] },
    other: { kept: true },
  });

  await change(reviews, host, { writer: "a", write: 2, changes: [{ kind: "delete", id: 2 }] });

  expect(host.metadata("w")).toStrictEqual({
    [reviewKey]: { review: noReview, taken: [["a", 2]] },
    other: { kept: true },
  });
});

test("a change of a workspace the host hasn't is refused, reading it again each time, until the host has it", async () => {
  const host = reviewHost();
  const reviews = reviewsKept();

  await expect(change(reviews, host, { writer: "a", write: 1, changes: [added] })).rejects.toThrow(
    "Paseo has no workspace w.",
  );
  await expect(change(reviews, host, { writer: "a", write: 1, changes: [added] })).rejects.toThrow(
    "Paseo has no workspace w.",
  );
  expect(host.reads()).toBe(2);

  host.add("w");
  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(host.reads()).toBe(3);
  expect(keptReview(host)).toStrictEqual({ ...noReview, comments: [comment] });
});

test("the review is read from the workspace once, whatever changes need it, until a write fails", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });
  await change(reviews, host, { writer: "a", write: 2, changes: [typed("Fix.")] });

  expect(host.reads()).toBe(1);

  host.fail(true);
  await expect(
    change(reviews, host, { writer: "a", write: 3, changes: [typed("")] }),
  ).rejects.toThrow("The host can't keep it.");
  host.fail(false);
  await change(reviews, host, { writer: "a", write: 3, changes: [typed("")] });

  expect(host.reads()).toBe(2);
  expect(keptReview(host)).toStrictEqual({ ...noReview, comments: [comment] });
});

test("the review is read from the workspace once, though all that needs it is a write the workspace keeps already, sent again and again", async () => {
  const host = hostWith();

  await change(reviewsKept(), host, { writer: "a", write: 1, changes: [added] });

  const reviews = reviewsKept();

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });
  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(host.reads()).toBe(2);
  expect(host.writes()).toBe(1);
});

test("each workspace's review is its own", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  host.add("other");

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(host.metadata("other")).toStrictEqual({});
});
