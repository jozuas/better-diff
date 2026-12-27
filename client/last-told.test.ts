import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { pullThread, threadsRead } from "../test/pull-threads";
import { noticeFor, onceClosed, shownOnce, stillTold, toldNow } from "./last-told";
import type { LastTold } from "./last-told";
import type { ReviewNotice } from "./posting-told";

const notice: ReviewNotice = { severity: "warning", said: "Hm." };

function toldAs(given: Partial<ReviewNotice> = {}, hasShown = false): LastTold {
  return { notice: { ...notice, ...given }, pull: "octo/sample#12", at: 1000, hasShown };
}

type Now = Parameters<typeof stillTold>[2];

const { read: unread, asOf: never } = { read: undefined, asOf: undefined };

const unknown: Now = { pull: "octo/sample#12", read: unread, asOf: never };

// Whether it's still said, with the comments with those IDs pending, and the pull request as it is now.
function isTold(given: Partial<ReviewNotice>, ids: readonly number[], now: Partial<Now> = {}) {
  const told = toldAs(given);

  const still = stillTold(
    told,
    ids.map((id) => ({ id })),
    { ...unknown, ...now },
  );

  expect([told, undefined]).toContain(still);

  return still !== undefined;
}

const ids = fc.uniqueArray(fc.integer({ min: 1, max: 5 }));

test("what's said of comments left pending is so for as long as each of them is, whatever's pending since", () => {
  fc.assert(
    fc.property(
      ids.filter((left) => left.length > 0),
      ids,
      (left, pending) => {
        const isEach = new Set([...left, ...pending]).size === pending.length;

        expect(isTold({ left }, pending)).toBe(isEach);
      },
    ),
  );
});

// The pull request as it's read with those of its threads resolved.
function resolved(...those: string[]): Partial<Now> {
  const threads = ["t1", "t2", "t3"].map((id) =>
    pullThread({ id, isResolved: those.includes(id) }),
  );

  return { read: threadsRead({ threads }) };
}

test("what's said of threads that weren't resolved is so for as long as any of them isn't, or a comment's left", () => {
  const unresolved = ["t1", "t2"];

  expect([
    isTold({ unresolved }, []),
    isTold({ unresolved }, [], resolved()),
    isTold({ unresolved }, [], resolved("t1", "t3")),
    isTold({ unresolved }, [1], resolved("t1", "t2")),
    isTold({ unresolved, left: [1] }, [], resolved("t1")),
    isTold({ unresolved, left: [1] }, [1], resolved("t1", "t2")),
    isTold({ unresolved, left: [1] }, [], resolved("t1", "t2")),
  ]).toStrictEqual([true, true, true, false, true, true, false]);
});

test("what's so only until GitHub's read again is no longer said once it has been since", () => {
  const read = threadsRead();

  expect([
    isTold({ isUntilRead: true }, []),
    isTold({ isUntilRead: true }, [], { read, asOf: 1000 }),
    isTold({ isUntilRead: true }, [], { read, asOf: 1001 }),
    isTold({}, [], { read, asOf: 1001 }),
  ]).toStrictEqual([true, true, false, true]);
});

test("what's said of another pull request than the branch has is kept as it was, and isn't said for this one", () => {
  const told = toldAs({ left: [1] });
  const { told: none } = { told: undefined };

  expect(stillTold(told, [], { ...unknown, pull: "octo/sample#13" })).toBe(told);
  expect(noticeFor(told, "octo/sample#13")).toBeUndefined();
  expect(noticeFor(told, "octo/sample#12")).toBe(told.notice);
  expect(noticeFor(none, "octo/sample#12")).toBeUndefined();
  expect(stillTold(none, [], unknown)).toBeUndefined();
});

test("once the review closes, what it has shown is over, but for what's left to do of what was posted", () => {
  const { told: none } = { told: undefined };

  for (const left of [{ left: [1] }, { unresolved: ["t1"] }]) {
    const told = toldAs(left, true);

    expect(onceClosed(told)).toBe(told);
  }

  expect(onceClosed(toldAs({}, true))).toBeUndefined();
  expect(onceClosed(toldAs({ left: [], unresolved: [] }, true))).toBeUndefined();
  expect(onceClosed(toldAs())).toStrictEqual(toldAs());
  expect(onceClosed(none)).toBeUndefined();
});

test("what's told while the review's closed is shown once it opens", () => {
  const { told: none } = { told: undefined };

  expect(shownOnce(toldAs())).toStrictEqual(toldAs({}, true));
  expect(shownOnce(none)).toBeUndefined();
});

test("what's told is as of now", () => {
  const { notice: nothing } = { notice: undefined };

  vi.useFakeTimers({ now: 1000 });

  expect(toldNow(notice, "octo/sample#12", true)).toStrictEqual(toldAs({}, true));
  expect(toldNow(nothing, "octo/sample#12", true)).toBeUndefined();

  vi.useRealTimers();
});
