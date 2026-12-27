import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { noReview } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import { reviewChange } from "../test/comments";
import {
  added,
  change,
  changeAll,
  comment,
  hostWith,
  inTurn,
  keptOn,
  keptReview,
  resending,
  settled,
  typed,
} from "../test/review-writes";
import type { Outcome } from "../test/review-writes";
import { reviewsKept } from "./reviews";

const turns = fc.array(
  fc.record(
    {
      writer: fc.constantFrom("a", "b"),
      changes: fc.array(reviewChange, { maxLength: 3 }),
      outcome: fc.constantFrom<Outcome>("kept", "refused", "lost"),
      restarts: fc.boolean(),
    },
    { noNullPrototype: true },
  ),
  { maxLength: 8 },
);

test("each write's changes are made once, in the order the host first kept the writes in, though a write is sent again, as where the host refused it or its answer was lost, and the server starts again", async () => {
  await fc.assert(
    fc.asyncProperty(turns, async (taken) => {
      const host = hostWith();
      const views = resending(host, reviewsKept);

      await inTurn(taken, views.take);
      await views.finish();

      const { review, taken: made } = views.expected();

      expect(keptReview(host)).toStrictEqual(review);
      expect(new Map(keptOn(host)?.taken)).toStrictEqual(made);
    }),
  );
});

test("a write the workspace keeps isn't made again, as one sent again where the answer was lost, nor is one before it, though the server started again since", async () => {
  const host = hostWith();

  await change(reviewsKept(), host, { writer: "a", write: 1, changes: [added] });
  await change(reviewsKept(), host, {
    writer: "b",
    write: 1,
    changes: [{ kind: "delete", id: 2 }],
  });

  const reviews = reviewsKept();

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });

  expect(keptReview(host)).toStrictEqual(noReview);

  await change(reviews, host, { writer: "a", write: 3, changes: [typed("Fix.")] });
  await change(reviews, host, { writer: "a", write: 2, changes: [added] });

  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, message: "Fix." },
    taken: [
      ["b", 1],
      ["a", 3],
    ],
  });
});

test("of the writes a view sends together, only those after the ones the workspace keeps are made, in turn, and the workspace keeps them at once, with the number of the last", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  await change(reviews, host, { writer: "a", write: 1, changes: [added] });
  await change(reviews, host, { writer: "b", write: 1, changes: [{ kind: "delete", id: 2 }] });
  await changeAll(reviews, host, "a", [
    { write: 1, changes: [added] },
    { write: 2, changes: [typed("Fi")] },
    { write: 3, changes: [typed("Fix.", "Fi")] },
  ]);

  expect(host.writes()).toBe(3);
  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, message: "Fix." },
    taken: [
      ["b", 1],
      ["a", 3],
    ],
  });
});

test("writes sent together that the workspace keeps already, each of them, aren't made again, and the workspace is left as it is", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  const writes = [
    { write: 1, changes: [added] },
    { write: 2, changes: [typed("Fix.")] },
  ];

  await changeAll(reviews, host, "a", writes);
  await change(reviews, host, { writer: "b", write: 1, changes: [typed("", "Fix.")] });
  await changeAll(reviews, host, "a", writes);

  expect(host.writes()).toBe(2);
  expect(keptReview(host)).toStrictEqual({ ...noReview, comments: [comment] });
});

test("writes sent together that the host can't keep are none of them kept, and sent again, all are", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  const writes = [
    { write: 1, changes: [added] },
    { write: 2, changes: [typed("Fix.")] },
  ];

  host.fail(true);

  await expect(changeAll(reviews, host, "a", writes)).rejects.toThrow("The host can't keep it.");
  expect(keptOn(host)).toBeUndefined();

  host.fail(false);
  await changeAll(reviews, host, "a", writes);

  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, comments: [comment], message: "Fix." },
    taken: [["a", 2]],
  });
});

test("a change answers once the workspace keeps it, and fails where it can't be kept; sent again, it's kept", async () => {
  const host = hostWith();
  const reviews = reviewsKept();
  const write = { writer: "a", write: 1, changes: [added] };

  host.fail(true);

  await expect(change(reviews, host, write)).rejects.toThrow("The host can't keep it.");
  expect(keptOn(host)).toBeUndefined();

  host.fail(false);
  await change(reviews, host, write);

  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, comments: [comment] },
    taken: [["a", 1]],
  });
});

test("a write the host kept, though its answer was lost, isn't made again when it's sent again, after another view's write", async () => {
  const host = hostWith();
  const reviews = reviewsKept();
  const write = { writer: "a", write: 1, changes: [typed("From a.")] };

  host.lose(true);

  await expect(change(reviews, host, write)).rejects.toThrow("The host's answer is lost.");
  expect(keptReview(host)).toStrictEqual({ ...noReview, message: "From a." });

  host.lose(false);
  await change(reviews, host, { writer: "b", write: 1, changes: [typed("From b.", "From a.")] });
  await change(reviews, host, write);

  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, message: "From b." },
    taken: [
      ["a", 1],
      ["b", 1],
    ],
  });
});

test("the server has the workspace keep one write at a time, and a write that fails doesn't fail the one waiting for it", async () => {
  const host = hostWith();
  const reviews = reviewsKept();

  host.hold(true);
  host.fail(true);

  const first = change(reviews, host, { writer: "a", write: 1, changes: [added] });

  await vi.waitFor(() => {
    expect(host.writes()).toBe(1);
  });
  host.fail(false);

  const second = change(reviews, host, { writer: "b", write: 1, changes: [typed("Fix.")] });

  await settled();

  expect(host.writes()).toBe(1);

  host.release();

  await expect(first).rejects.toThrow("The host can't keep it.");
  await vi.waitFor(() => {
    expect(host.writes()).toBe(2);
  });
  expect(keptOn(host)).toBeUndefined();

  host.release();
  await second;

  expect(keptOn(host)).toStrictEqual({
    review: { ...noReview, message: "Fix." },
    taken: [["b", 1]],
  });
});

// The message typed, as by a view from before a change said what it was typed over.
function typing(text: string): ReviewChange[] {
  return [{ kind: "message", text }];
}

test("a workspace keeps the numbers of the last writes of the sixteen views that wrote last, the latest last, and makes a write of a view before them again", async () => {
  const host = hostWith();
  const reviews = reviewsKept();
  const writers = Array.from({ length: 17 }, (_, at) => `view ${at}`);

  await inTurn(writers.slice(0, 16), async (writer) => {
    await change(reviews, host, { writer, write: 1, changes: typing(writer) });
  });

  expect(keptOn(host)?.taken).toStrictEqual(writers.slice(0, 16).map((writer) => [writer, 1]));

  await change(reviews, host, { writer: "view 0", write: 2, changes: typing("Again.") });

  expect(keptOn(host)?.taken).toStrictEqual([
    ...writers.slice(1, 16).map((writer) => [writer, 1]),
    ["view 0", 2],
  ]);

  await change(reviews, host, { writer: "view 16", write: 1, changes: typing("view 16") });

  expect(keptOn(host)?.taken).toStrictEqual([
    ...writers.slice(2, 16).map((writer) => [writer, 1]),
    ["view 0", 2],
    ["view 16", 1],
  ]);

  await change(reviews, host, { writer: "view 1", write: 1, changes: typing("view 1") });

  expect(keptReview(host).message).toBe("view 1");
});
