import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { noReview } from "../shared/review";
import { added, changing, comment, deleted, told, typed, viewOf } from "../test/answered-view";
import { pageStorage } from "../test/page-storage";
import { leftWrites } from "./left-writes";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("as the page goes away, a view sends at once the write under way again, together with the changes made since in a write after it", () => {
  const { review, sent } = viewOf();

  void review.change(added);
  void review.change(typed("F"));
  void review.change(typed("Fix.", "F"));
  review.leave();

  expect(sent).toStrictEqual([
    [{ write: 1, changes: [added] }],
    [
      { write: 1, changes: [added] },
      { write: 2, changes: [typed("Fix.")] },
    ],
  ]);
});

test("as the page goes away, a view sends at once a write that couldn't be kept, together with the changes made since, without waiting to try it again", async () => {
  const { review, sent, fail } = viewOf();

  void review.change(added);
  void review.change(typed("Fix."));
  await fail();
  review.leave();

  expect(sent).toStrictEqual([
    [{ write: 1, changes: [added] }],
    [
      { write: 1, changes: [added] },
      { write: 2, changes: [typed("Fix.")] },
    ],
  ]);
});

test("a view that goes away with all its writes kept sends nothing more", async () => {
  const { review, sent, keep } = viewOf();

  void review.change(added);
  await keep();
  review.leave();

  expect(sent).toStrictEqual([[{ write: 1, changes: [added] }]]);
});

test("writes sent as the page goes away that can't be kept don't say so, and the one after the write under way is sent again once that one is kept, should the page stay", async () => {
  const { review, sent, failed, keep, fail } = viewOf();
  const kept: string[] = [];

  changing(review, kept, "added", added);
  changing(review, kept, "Fix.", typed("Fix."));
  review.leave();
  await fail();

  expect(failed).not.toHaveBeenCalled();

  await keep(0);

  expect(kept).toStrictEqual(["added"]);
  expect(sent.slice(2)).toStrictEqual([[{ write: 2, changes: [typed("Fix.")] }]]);

  await keep();

  expect(kept).toStrictEqual(["added", "Fix."]);
});

test("should the page stay, and the write under way can't be kept, it's tried again together with the write made as the page went away, and both are kept at once", async () => {
  const { review, sent, failed, keep, fail } = viewOf();
  const kept: string[] = [];

  changing(review, kept, "added", added);
  changing(review, kept, "Fix.", typed("Fix."));
  review.leave();
  await keep();
  await fail(0);

  expect(failed).toHaveBeenCalledTimes(1);
  expect(kept).toStrictEqual([]);

  await vi.advanceTimersByTimeAsync(5000);

  expect(sent.slice(2)).toStrictEqual([
    [
      { write: 1, changes: [added] },
      { write: 2, changes: [typed("Fix.")] },
    ],
  ]);

  void review.change(deleted);
  await keep();

  expect(kept).toStrictEqual(["added", "Fix."]);
  expect(sent.slice(3)).toStrictEqual([[{ write: 3, changes: [deleted] }]]);
});

const edited = { kind: "edit", id: 2, body: "Why not?" } as const;

test("a view sends what the workspace's views left as their pages went away before its own writes, and has it left no more once it's kept", async () => {
  const storage = pageStorage();
  const gone = viewOf(storage);
  const { review, sent, keep } = viewOf(storage);

  void gone.review.change(added);
  void gone.review.change(typed("Fix."), edited);
  gone.review.leave();
  review.resend();
  void review.change(deleted);

  const left = [
    { write: 1, changes: [added] },
    { write: 2, changes: [typed("Fix."), edited] },
  ];

  expect(sent).toStrictEqual([left]);
  expect(leftWrites("w", storage).read()).toStrictEqual([
    { writer: gone.review.writer, writes: left },
  ]);

  await keep();

  expect(sent.slice(1)).toStrictEqual([[{ write: 1, changes: [deleted] }]]);
  expect(leftWrites("w", storage).read()).toStrictEqual([]);

  await keep();

  expect(sent).toHaveLength(2);
});

test("a view that no view left anything for sends nothing", () => {
  const { review, sent } = viewOf();

  review.resend();

  expect(sent).toStrictEqual([]);
});

test("what views left that can't be kept says so, and is tried again every five seconds, still left meanwhile", async () => {
  const storage = pageStorage();
  const gone = viewOf(storage);
  const { review, sent, failed, keep, fail } = viewOf(storage);

  void gone.review.change(added);
  gone.review.leave();
  review.resend();
  await fail();

  expect(failed).toHaveBeenCalledTimes(1);
  expect(leftWrites("w", storage).read()).toHaveLength(1);

  await vi.advanceTimersByTimeAsync(5000);

  expect(sent).toStrictEqual([[{ write: 1, changes: [added] }], [{ write: 1, changes: [added] }]]);

  await keep();

  expect(failed).toHaveBeenCalledTimes(1);
  expect(leftWrites("w", storage).read()).toStrictEqual([]);
});

test("should the page stay, what its view left is left until all of it is kept, and then no more", async () => {
  const storage = pageStorage();
  const { review, keep } = viewOf(storage);

  void review.change(added);
  void review.change(typed("Fix."));
  review.leave();
  await keep(0);

  expect(leftWrites("w", storage).read()).toHaveLength(1);

  await keep();

  expect(leftWrites("w", storage).read()).toStrictEqual([]);
});

test("a view that goes away with all its writes kept leaves nothing, though it hasn't been told of them", async () => {
  const storage = pageStorage();
  const { review, keep } = viewOf(storage);

  void review.change(added);
  await keep();
  review.leave();

  expect(leftWrites("w", storage).read()).toStrictEqual([]);
});

test("a view gives what it shows each time it's told of the workspace, with what it showed before, and the changes it hadn't been told of", async () => {
  const { review, keep } = viewOf();
  const late = { ...noReview, message: "Hm", late: [{ text: "Fix." }] };

  void review.change(added);
  void review.change(typed("Fix."));
  await keep();

  expect(review.told(told({ ...noReview, message: "Hm" }, 1))).toStrictEqual({
    before: { ...noReview, comments: [comment], message: "Fix." },
    now: late,
    changes: [added, typed("Fix.")],
  });

  await keep();

  expect(review.told(told(late, 2))).toStrictEqual({
    before: late,
    now: late,
    changes: [typed("Fix.")],
  });
  expect(review.told()).toStrictEqual({ before: late, now: late, changes: [] });
  expect(review.told(told(noReview, 2))).toStrictEqual({
    before: late,
    now: noReview,
    changes: [],
  });
});

test("a view gives what the workspace's views left with the changes until it's told of it, once it's kept", async () => {
  const storage = pageStorage();
  const gone = viewOf(storage);
  const { review, keep } = viewOf(storage);
  const kept = { ...noReview, message: "Fix." };

  void gone.review.change(added);
  void gone.review.change(typed("Fix."));
  gone.review.leave();

  expect(review.told(told(noReview)).changes).toStrictEqual([]);

  review.resend();

  expect(review.told(told(noReview)).changes).toStrictEqual([added, typed("Fix.")]);

  await keep();

  expect([kept, kept].map((each) => review.told(told(each)).changes)).toStrictEqual([
    [added, typed("Fix.")],
    [],
  ]);
});
