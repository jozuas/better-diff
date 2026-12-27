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

// Whether it's still said, with the comments and replies with those IDs pending, and the pull request as it
// is now.
function isTold(
  given: Partial<ReviewNotice>,
  comments: readonly number[],
  now: Partial<Now> = {},
  replies: readonly number[] = [],
) {
  const told = toldAs(given);

  const still = stillTold(
    told,
    { comments: comments.map((id) => ({ id })), replies: replies.map((id) => ({ id })) },
    { ...unknown, ...now },
  );

  expect([told, undefined]).toContain(still);

  return still !== undefined;
}

const ids = fc.uniqueArray(fc.integer({ min: 1, max: 5 }));

// The IDs of both, those of the second told apart from the same ones of the first.
function both([comments, replies]: readonly [number[], number[]]): number[] {
  return [...comments, ...replies.map((id) => -id)];
}

test("what's said of comments and replies left pending is so for as long as each of them is, whatever's pending since", () => {
  const some = fc.tuple(ids, ids);

  fc.assert(
    fc.property(
      some.filter(([left, strays]) => left.length + strays.length > 0),
      some,
      (stay, pending) => {
        const [left, strays] = stay;
        const [comments, replies] = pending;
        const all = both(pending);

        expect(isTold({ left, strays }, comments, {}, replies)).toBe(
          new Set([...both(stay), ...all]).size === all.length,
        );
      },
    ),
    {
      examples: [
        [
          [[], [1]],
          [[1], []],
        ],
        [
          [[], [1]],
          [[], [1]],
        ],
        [
          [[1], []],
          [[1], []],
        ],
      ],
    },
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
    isTold({ unresolved, left: [1, 2] }, [], resolved("t1", "t2")),
  ]).toStrictEqual([true, true, true, false, true, true, false, false]);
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
  const { told: nothing } = { told: undefined };
  const none = { comments: [], replies: [] };

  expect(stillTold(told, none, { ...unknown, pull: "octo/sample#13" })).toBe(told);
  expect(noticeFor(told, "octo/sample#13", unread)).toBeUndefined();
  expect(noticeFor(told, "octo/sample#12", unread)).toBe(told.notice);
  expect(noticeFor(nothing, "octo/sample#12", unread)).toBeUndefined();
  expect(stillTold(nothing, none, unknown)).toBeUndefined();
});

function readInto(into: string) {
  return threadsRead({ into });
}

test("where GitHub refused a comment's line, and the pull request's read to be into another branch since, that's why, and only then", () => {
  const refused = toldAs({ into: "main" });

  expect(noticeFor(refused, refused.pull, readInto("next"))).toStrictEqual({
    ...refused.notice,
    said: "Nothing was posted: the pull request is into next now. Post again without what's marked below.",
  });
  expect(noticeFor(refused, refused.pull, readInto("main"))).toBe(refused.notice);
  expect(noticeFor(refused, refused.pull, unread)).toBe(refused.notice);

  const other = toldAs();

  expect(noticeFor(other, other.pull, readInto("next"))).toBe(other.notice);
});

test("once the review closes, what it has shown is over, whatever's left of what was posted", () => {
  const { told: none } = { told: undefined };

  for (const left of [{}, { left: [1] }, { unresolved: ["t1"] }]) {
    expect(onceClosed(toldAs(left, true))).toBeUndefined();
    expect(onceClosed(toldAs(left))).toStrictEqual(toldAs(left));
  }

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
