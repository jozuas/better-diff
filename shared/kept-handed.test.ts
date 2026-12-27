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

// How each thread was last sent, once the changes are made, by its ID, as a simpler model has it: of
// each thread apart from the others, the last change that sent it, and the first after it that ended
// the turn on what was sent then.
function modelled(changes: readonly HandedChange[]): Map<string, HandedThread> {
  const last = new Map<string, HandedThread>();

  for (const id of ["t1", "t2", "t3"]) {
    const at = changes.findLastIndex(
      (change) => change.kind === "handed" && change.threads.some(({ thread }) => thread === id),
    );

    const sending = changes[at];

    const sent =
      sending?.kind === "handed" ? sending.threads.find(({ thread }) => thread === id) : undefined;

    if (sent !== undefined) {
      const end = changes
        .slice(at)
        .flatMap((change) => (change.kind === "ended" ? [change] : []))
        .find((change) => change.agent === sent.agent && change.sent === sent.sent);

      last.set(id, end === undefined ? sent : { ...sent, title: end.title, ended: end.ended });
    }
  }

  return last;
}

test("a thread is kept as it was last sent, with how the agent's turn on it ended, as was first said, however often it was sent before", () => {
  fc.assert(
    fc.property(fc.array(handedChanges, { maxLength: 8 }), (changes) => {
      const threads = handedChangedBy([], changes);

      expect(threads.map(({ thread }) => thread)).toHaveLength(modelled(changes).size);
      expect(new Map(threads.map((each) => [each.thread, each]))).toStrictEqual(modelled(changes));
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

test("the 200 threads sent last are kept, and one sent again is one of the last", () => {
  const all = Array.from({ length: 200 }, (_, at) => handedOne({ thread: `t${at}` }));
  const again = handedOne({ thread: "t0", agent: "a2" });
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
