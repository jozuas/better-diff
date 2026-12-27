import * as fc from "fast-check";
import { expect, test } from "vitest";

import { handedChanges, handedOne } from "../test/handed";
import type { HandedChange, HandedThread } from "./handed";
import {
  handedChangedBy,
  handedKeptIn,
  handedToldIn,
  handedWrittenBy,
  keepingHanded,
} from "./kept-handed";
import type { KeptHanded } from "./kept-handed";

const key = "better-diff.handed-threads";

const none: KeptHanded = { threads: [], taken: [] };

interface Sending extends HandedThread {
  // Which of the changes sent it.
  at: number;
}

// How each thread was sent to each agent last, with the first that was said since of how that turn ended.
function lastToEach(changes: readonly HandedChange[]): Sending[] {
  const last = new Map<string, Sending>();

  for (const [at, change] of changes.entries()) {
    const sent = change.kind === "handed" ? change.threads : [];
    const since = changes.slice(at).flatMap((each) => (each.kind === "ended" ? [each] : []));

    for (const each of sent) {
      const end = since.find((ending) => ending.agent === each.agent && ending.sent === each.sent);
      const over = end && { title: end.title, ended: end.ended };

      last.set(`${each.thread} ${each.agent}`, { ...each, ...over, at });
    }
  }

  return [...last.values()];
}

// What's kept once the changes are made, as a simpler model has it: the last time each thread was sent,
// and the last it was sent to each other agent, unless it was said since how that ended.
function modelled(changes: readonly HandedChange[]): HandedThread[] {
  const each = lastToEach(changes).toSorted((one, other) => one.at - other.at);

  return each.flatMap(({ at, ...sent }) => {
    const isLast = each.every((other) => other.thread !== sent.thread || other.at <= at);

    return isLast || sent.ended === undefined ? [sent] : [];
  });
}

test("a thread is kept as it was last sent, with how the agent's turn on it ended, as was first said, and as it was sent to each other agent whose turn on it hasn't, however often it was sent", () => {
  fc.assert(
    fc.property(fc.array(handedChanges, { maxLength: 8 }), (changes) => {
      const threads = handedChangedBy([], changes);
      const expected = modelled(changes);

      expect(threads).toHaveLength(expected.length);
      expect(threads).toStrictEqual(expect.arrayContaining(expected));
      expect(new Map(threads.map((each) => [each.thread, each]))).toStrictEqual(
        new Map(expected.map((each) => [each.thread, each])),
      );
    }),
  );
});

test("changes made one after another, or some of them first, come out the same, and leave what they're made of as it was", () => {
  fc.assert(
    fc.property(fc.array(handedChanges), fc.array(handedChanges), (first, second) => {
      const before = handedChangedBy([], first);
      const asBefore = structuredClone(before);

      expect(handedChangedBy(before, second)).toStrictEqual(
        handedChangedBy([], [...first, ...second]),
      );
      expect(before).toStrictEqual(asBefore);
    }),
  );
});

test("the 200 sent last are kept, and a thread sent to an agent again is one of the last", () => {
  const all = Array.from({ length: 200 }, (_, at) => handedOne({ thread: `t${at}` }));
  const again = handedOne({ thread: "t0", sent: 2000 });
  const other = handedOne({ thread: "new" });

  expect(handedChangedBy([], [{ kind: "handed", threads: all }])).toStrictEqual(all);
  expect(
    handedChangedBy(all, [
      { kind: "handed", threads: [again] },
      { kind: "handed", threads: [other] },
    ]),
  ).toStrictEqual([...all.slice(2), again, other]);
});

test("a view's writes are made once, however often they're sent, and what it's told says how many are", () => {
  const sent = { write: 1, changes: [{ kind: "handed" as const, threads: [handedOne()] }] };
  const now: KeptHanded = { threads: [handedOne()], taken: [["a", 1]] };

  expect(handedWrittenBy(none, { writer: "a", writes: [sent] })).toStrictEqual(now);
  expect(handedWrittenBy(now, { writer: "a", writes: [sent] })).toBeUndefined();
  expect(handedToldIn(keepingHanded(now), "a")).toStrictEqual({
    taken: 1,
    threads: [handedOne()],
  });
  expect(handedToldIn(keepingHanded(now), "b")).toStrictEqual({
    taken: 0,
    threads: [handedOne()],
  });
});

test("the threads sent are read as they're kept, beside what else the workspace keeps, and as none where it keeps none", () => {
  const threads = [handedOne({ ended: { at: 2000, failed: false } }), handedOne({ thread: "t2" })];
  const now: KeptHanded = { threads, taken: [["a", 2]] };

  expect(keepingHanded(now)).toStrictEqual({ [key]: now });
  expect(handedKeptIn({ ...keepingHanded(now), "better-diff.review": {} })).toStrictEqual(now);

  for (const nothing of [undefined, {}, { "better-diff.review": now }]) {
    expect(handedKeptIn(nothing)).toStrictEqual(none);
  }
});

test("what another version keeps of them that this one can't read isn't told of as none", () => {
  const later = { [key]: { threads: [{ ...handedOne(), sent: "today" }], taken: [["later", 3]] } };

  expect(handedKeptIn(later)).toBe("unreadable");
  expect(handedToldIn(later, "later")).toBeUndefined();
});
