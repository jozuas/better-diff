import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { added, changing, deleted, typed, viewOf } from "../test/answered-view";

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
  void review.change(typed("Fix."));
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
