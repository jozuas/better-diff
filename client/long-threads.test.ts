import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import { allOf, betweenSaid, commentsShown, cutTo, showsWhole, withOne } from "./long-threads";

// A thread with as many comments, each by its number, from the first.
function threadOf(count: number) {
  return pullThread({
    comments: Array.from({ length: count }, (_, at) => threadComment({ id: `c${at}` })),
  });
}

const none: ReadonlySet<string> = new Set();

test("a thread of up to five comments shows them all, and a longer one its first and its last two, with how many are between them", () => {
  const five = threadOf(5);
  const six = threadOf(6);

  expect(commentsShown(five, none)).toStrictEqual({
    before: five.comments,
    between: [],
    after: [],
  });
  expect(commentsShown(six, none)).toStrictEqual({
    before: six.comments.slice(0, 1),
    between: six.comments.slice(1, 4),
    after: six.comments.slice(4),
  });
  expect(betweenSaid(commentsShown(six, none), [])).toBe("Show 3 more comments");
});

test("a long thread shows all of its comments once it's unfolded, or where nothing's folded", () => {
  const thread = threadOf(9);
  const all = { before: thread.comments, between: [], after: [] };

  expect(commentsShown(thread, new Set([thread.id]))).toStrictEqual(all);
  expect(commentsShown(thread)).toStrictEqual(all);
  expect(commentsShown(thread, new Set(["c1"])).between).toHaveLength(6);
});

test("no comment of a thread is lost, or out of order, whatever shows of it", () => {
  fc.assert(
    fc.property(fc.nat({ max: 12 }), fc.subarray(allOf(threadOf(12))), (count, unfolded) => {
      const thread = threadOf(count);
      const shown = commentsShown(thread, new Set(unfolded));

      expect([...shown.before, ...shown.between, ...shown.after]).toStrictEqual(thread.comments);
    }),
  );
});

test("what shows the comments left out says how many of them are new", () => {
  const thread = threadOf(9);
  const shown = commentsShown(thread, none);

  expect(betweenSaid(shown, thread.comments.slice(5))).toBe("Show 6 more comments, 2 new");
  expect(betweenSaid(shown, thread.comments.slice(7))).toBe("Show 6 more comments");
});

test("a comment is cut to 12 lines once it has more than 15, and until it's known how many it has, shows no more than those", () => {
  expect(cutTo(301, 20, false)).toStrictEqual({ maxHeight: 240, isCut: true });
  expect(cutTo(300, 20, false)).toStrictEqual({ maxHeight: undefined, isCut: false });
  expect(cutTo(undefined, 20, false)).toStrictEqual({ maxHeight: 300, isCut: false });
});

test("a comment that's to show whole is never cut, however long it is", () => {
  fc.assert(
    fc.property(fc.option(fc.nat(), { nil: undefined }), fc.nat(), (height, line) => {
      expect(cutTo(height, line, true)).toStrictEqual({ maxHeight: undefined, isCut: false });
    }),
  );
});

test("the last of the new comments shows whole, and any other once it's unfolded, or where nothing's folded", () => {
  const { comments } = threadOf(3);

  function whole(fresh: typeof comments, unfolded?: ReadonlySet<string>) {
    return comments.map((comment) => showsWhole(comment, fresh, unfolded));
  }

  expect(whole(comments, none)).toStrictEqual([false, false, true]);
  expect(whole([], new Set(["c1"]))).toStrictEqual([false, true, false]);
  expect(whole([])).toStrictEqual([true, true, true]);
});

test("all that a thread can have unfolded is every comment, and those left out", () => {
  const thread = threadOf(7);
  const unfolded = new Set(allOf(thread));

  expect(commentsShown(thread, unfolded).between).toStrictEqual([]);
  expect(thread.comments.every((comment) => showsWhole(comment, [], unfolded))).toBe(true);
});

test("an ID is added and taken out, and where that changes nothing, the IDs are the same ones", () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.constantFrom("a", "b", "c", "d")),
      fc.constantFrom("a", "b", "c", "d"),
      fc.boolean(),
      (ids, id, has) => {
        const before = new Set(ids);
        const after = withOne(before, id, has);

        expect(after === before).toBe(ids.includes(id) === has);
        expect(after.has(id)).toBe(has);
        expect([...after].filter((each) => each !== id)).toStrictEqual(
          ids.filter((each) => each !== id),
        );
      },
    ),
  );
});
