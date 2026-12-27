import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { noReview } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import { added, changing, comment, deleted, told, typed, viewOf } from "../test/answered-view";
import { pageStorage } from "../test/page-storage";
import { leftWrites } from "./left-writes";
import { reviewingThrough } from "./workspace-review";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a view shows its changes at once, over the review the server tells of", () => {
  const { review } = viewOf();

  void review.change(added);
  review.told(told({ ...noReview, message: "Fix." }));

  expect(review.value()).toStrictEqual({ ...noReview, comments: [comment], message: "Fix." });
});

test("a view shows its changes over the review the server tells of, though kept, until the server tells that the workspace keeps them", async () => {
  const { review, keep } = viewOf();

  void review.change(added);
  await keep();
  review.told(told({ ...noReview, message: "Fix." }));

  expect(review.value().comments).toStrictEqual([comment]);

  review.told(told(noReview, 1));

  expect(review.value()).toStrictEqual(noReview);
});

test("a view told of a review that can't be read goes on showing what it did, with its own changes, until it's told of one that can", () => {
  const { review } = viewOf();

  review.told(told({ ...noReview, message: "Fix." }));
  void review.change(added);
  review.told();

  expect(review.value()).toStrictEqual({ ...noReview, comments: [comment], message: "Fix." });

  review.told(told(noReview, 1));

  expect(review.value()).toStrictEqual(noReview);
});

test("changes made while a write is under way are sent together in the next, once it's kept, and each is kept once its write is", async () => {
  const { review, sent, keep } = viewOf();
  const kept: string[] = [];

  changing(review, kept, "F", typed("F"));
  changing(review, kept, "added", added);
  changing(review, kept, "Fix", typed("Fix", "F"));

  await keep();

  expect(kept).toStrictEqual(["F"]);
  expect(sent).toStrictEqual([
    [{ write: 1, changes: [typed("F")] }],
    [{ write: 2, changes: [added, typed("Fix", "F")] }],
  ]);

  await keep();

  expect(kept).toStrictEqual(["F", "added", "Fix"]);
});

test("the message typed takes the place of that typed before it that isn't sent yet, over what that was, though other changes are made with it", async () => {
  const { review, sent, keep } = viewOf();

  void review.change(typed("F"));
  void review.change(typed("Fi", "F"));
  void review.change(added, typed("Fix", "Fi"));

  expect(review.value().message).toBe("Fix");

  await keep();

  expect(sent.at(-1)).toStrictEqual([{ write: 2, changes: [added, typed("Fix", "F")] }]);
});

test.each<ReviewChange>([
  { kind: "setAside", to: 12 },
  { kind: "takeBack", to: 13 },
])(
  "a message typed stays to be sent before what sets it aside for another, as $kind does",
  async (setsAside) => {
    const { review, sent, keep } = viewOf();
    const forTwelve: ReviewChange = { kind: "message", text: "Fi", said: "", messageTo: 12 };

    review.told(told({ ...noReview, aside: [{ to: 13, text: "" }] }));
    void review.change(added);
    void review.change(forTwelve);
    void review.change(setsAside, typed("F"));
    void review.change(typed("Fix", "F"));

    expect(review.value().message).toBe("Fix");
    expect(review.value().aside).toContainEqual({ to: 12, text: "Fi" });

    await keep();

    expect(sent.at(-1)).toStrictEqual([
      { write: 2, changes: [forTwelve, setsAside, typed("Fix")] },
    ]);
  },
);

test("a message typed takes the place of none it wasn't typed over, nor of one that doesn't say what that was typed over", async () => {
  const { review, sent, keep } = viewOf();
  const earlier: ReviewChange = { kind: "message", text: "Fi" };

  void review.change(added);
  void review.change(earlier);
  void review.change(typed("Fix", "Fi"));
  void review.change(typed("Hm", "Fi"));

  expect(review.value()).toMatchObject({ message: "Fix", late: [{ text: "Hm" }] });

  await keep();

  expect(sent.at(-1)).toStrictEqual([
    { write: 2, changes: [earlier, typed("Fix", "Fi"), typed("Hm", "Fi")] },
  ]);
});

test("a message started once another's emptied leaves that emptied, as it may be for another than that was", async () => {
  const { review, sent, keep } = viewOf();
  const started: ReviewChange = { kind: "message", text: "Hm", said: "", messageTo: 12 };

  void review.change(added);
  void review.change(typed("Fix"));
  void review.change(typed("", "Fix"));
  void review.change(started);

  expect(review.value().message).toBe("Hm");

  await keep();

  expect(sent.at(-1)).toStrictEqual([{ write: 2, changes: [typed(""), started] }]);
});

test("a message typed over one that came late, or is the review's in its place, isn't sent as typed over what that was", async () => {
  const { review, sent, keep } = viewOf();
  const swapped: ReviewChange = { kind: "useLate", message: { text: "Late" } };

  review.told(told({ ...noReview, message: "Hm", late: [{ text: "Late" }] }));
  void review.change(added);
  void review.change(typed("Late", "Hm"), swapped, typed("Later", "Late"));

  await keep();

  expect(sent.at(-1)).toStrictEqual([
    { write: 2, changes: [typed("Late", "Hm"), swapped, typed("Later", "Late")] },
  ]);
});

test("once a change is kept, it's sent no more, and the page is asked once to forget it", async () => {
  const forgotten: string[] = [];

  const { review, sent, failed, keep } = viewOf({
    ...pageStorage(),
    removeItem: (key) => {
      forgotten.push(key);
    },
  });

  void review.change(added);
  await keep();
  await vi.advanceTimersByTimeAsync(10_000);

  expect(sent).toHaveLength(1);
  expect(forgotten).toHaveLength(1);
  expect(failed).not.toHaveBeenCalled();
});

test("a change made while a write is under way says so where its own write can't be kept", async () => {
  const { review, failed, keep, fail } = viewOf();

  void review.change(added);
  void review.change(typed("Fix."));
  await keep();
  await fail();

  expect(failed).toHaveBeenCalledTimes(1);
});

test("a write that can't be kept still shows, says so, and is tried again five seconds later", async () => {
  const { review, sent, failed, fail } = viewOf();

  void review.change(added);
  await fail();

  expect(failed).toHaveBeenCalledTimes(1);
  expect(review.value().comments).toStrictEqual([comment]);

  await vi.advanceTimersByTimeAsync(4999);

  expect(sent).toHaveLength(1);

  await vi.advanceTimersByTimeAsync(1);

  expect(sent).toStrictEqual([[{ write: 1, changes: [added] }], [{ write: 1, changes: [added] }]]);
});

test("a write that can't be kept is tried again every five seconds, without saying so again, until it's kept", async () => {
  const { review, sent, failed, keep, fail } = viewOf();
  const kept: string[] = [];

  changing(review, kept, "added", added);
  await fail();
  await vi.advanceTimersByTimeAsync(5000);
  await fail();
  await vi.advanceTimersByTimeAsync(5000);

  expect(sent).toHaveLength(3);
  expect(failed).toHaveBeenCalledTimes(1);

  await keep();
  await vi.advanceTimersByTimeAsync(10_000);

  expect(kept).toStrictEqual(["added"]);
  expect(sent).toHaveLength(3);
});

test("a change made while a write can't be kept tries it again at once, before the change, and says so again where it fails", async () => {
  const { review, sent, failed, keep, fail } = viewOf();

  void review.change(added);
  await fail();
  void review.change(typed("Fix."));

  expect(sent).toStrictEqual([[{ write: 1, changes: [added] }], [{ write: 1, changes: [added] }]]);

  await fail();

  expect(failed).toHaveBeenCalledTimes(2);

  await vi.advanceTimersByTimeAsync(5000);
  await keep();

  expect(sent.at(-1)).toStrictEqual([{ write: 2, changes: [typed("Fix.")] }]);
});

test("changes made while a write that couldn't be kept is tried again are sent together in the write after it", async () => {
  const { review, sent, keep, fail } = viewOf();

  void review.change(added);
  await fail();
  void review.change(typed("Fix."));
  void review.change(deleted);
  await keep();

  expect(sent).toStrictEqual([
    [{ write: 1, changes: [added] }],
    [{ write: 1, changes: [added] }],
    [{ write: 2, changes: [typed("Fix."), deleted] }],
  ]);
});

test("a write the server didn't answer shows until the server tells that the workspace keeps it, and is sent again, though the workspace keeps it by then", async () => {
  const { review, sent, keep, fail } = viewOf();

  void review.change(added);
  await fail();
  review.told(told(noReview));

  expect(review.value().comments).toStrictEqual([comment]);

  review.told(told({ ...noReview, message: "Fix." }, 1));

  expect(review.value()).toStrictEqual({ ...noReview, message: "Fix." });

  await vi.advanceTimersByTimeAsync(5000);
  await keep();

  expect(sent).toHaveLength(2);
  expect(review.value()).toStrictEqual({ ...noReview, message: "Fix." });
});

test("a view shows only those of its writes after the ones the server tells that the workspace keeps", async () => {
  const { review, keep } = viewOf();

  void review.change(added);
  void review.change(typed("Fix."));
  await keep();
  review.told(told(noReview, 1));

  expect(review.value()).toStrictEqual({ ...noReview, message: "Fix." });
});

test("a change of nothing changes nothing, and sends nothing", () => {
  const { review, sent } = viewOf();
  const before = review.value();

  void review.change();

  expect(sent).toStrictEqual([]);
  expect(review.value()).toBe(before);
});

test("a view's review is the same until it changes, and those that listen hear only that it changed, until they stop", () => {
  const { review } = viewOf();
  const heard = vi.fn<() => void>();
  const stop = review.subscribe(heard);

  review.told(told({ ...noReview, message: "Fix." }));

  const read = review.value();

  review.told(told({ ...noReview, message: "Fix." }));

  expect(review.value()).toBe(read);
  expect(heard).toHaveBeenCalledTimes(1);

  stop();
  review.told(told({ ...noReview, comments: [comment], message: "Fix." }));

  expect(heard).toHaveBeenCalledTimes(1);
  expect(review.value().comments).toStrictEqual([comment]);
});

test("the files marked as reviewed are the same list until they change, whatever else does", () => {
  const { review } = viewOf();
  const marks = [{ path: "a.txt", version: "100644 1111" }];

  review.told(told({ ...noReview, marks }));

  const shown = review.value().marks;

  expect(shown).toStrictEqual(marks);

  review.told(told({ ...noReview, message: "Fix.", marks: structuredClone(marks) }));

  expect(review.value()).toStrictEqual({ ...noReview, message: "Fix.", marks });
  expect(review.value().marks).toBe(shown);

  void review.change({ kind: "unmark", paths: ["a.txt"] });

  expect(review.value().marks).toStrictEqual([]);
});

test("the resolved threads the viewer's seen are the same list until they change, whatever else does", () => {
  const { review } = viewOf();
  const seen = [{ thread: "t1", last: "c1" }];

  review.told(told({ ...noReview, seen }));

  const shown = review.value().seen;

  review.told(told({ ...noReview, message: "Fix.", seen: structuredClone(seen) }));

  expect(review.value()).toStrictEqual({ ...noReview, message: "Fix.", seen });
  expect(review.value().seen).toBe(shown);

  review.told(told({ ...noReview, seen: [{ thread: "t1", last: "c2" }] }));

  expect(review.value().seen).toStrictEqual([{ thread: "t1", last: "c2" }]);

  review.told(told(noReview));

  expect(review.value()).toStrictEqual(noReview);
});

test("the comments pending are the same list until they change, though the message is typed, and told of", () => {
  const { review } = viewOf();

  review.told(told({ ...noReview, comments: [comment] }));

  const shown = review.value().comments;

  void review.change(typed("Fix.", "F"));
  review.told(told({ ...noReview, comments: [structuredClone(comment)], message: "F" }));

  expect(review.value()).toStrictEqual({ ...noReview, comments: [comment], message: "Fix." });
  expect(review.value().comments).toBe(shown);

  void review.change(deleted);

  expect(review.value().comments).toStrictEqual([]);
});

test("a view sends its writes for its workspace, and says those that couldn't be kept couldn't, with the latest of what does each", async () => {
  const sending = {
    change: vi.fn<() => Promise<Record<string, never>>>(),
    failed: vi.fn<() => void>(),
  };

  const latest = { current: sending };
  const review = reviewingThrough("w", latest, leftWrites("w", pageStorage()));

  sending.change.mockRejectedValue(new Error("The host can't be reached."));
  latest.current = { ...sending, failed: vi.fn<() => void>() };
  void review.change(added);
  await vi.advanceTimersByTimeAsync(0);

  expect(sending.change).toHaveBeenCalledWith({
    workspace: "w",
    writer: review.writer,
    writes: [{ write: 1, changes: [added] }],
  });
  expect(sending.failed).not.toHaveBeenCalled();
  expect(latest.current.failed).toHaveBeenCalledTimes(1);
});

test("each view's writer is its own", () => {
  expect(viewOf().review.writer).not.toBe(viewOf().review.writer);
});
