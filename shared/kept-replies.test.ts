import * as fc from "fast-check";
import { expect, test } from "vitest";

import { replyChange, replyOf } from "../test/replies";
import {
  keepingReplies,
  repliesChangedBy,
  repliesKeptIn,
  repliesPendingIn,
  repliesToldIn,
  repliesWrittenBy,
} from "./kept-replies";
import type { KeptReplies } from "./kept-replies";
import type { Reply, ReplyChange } from "./replies";

const key = "better-diff.replies";

const none: KeptReplies = { replies: [], taken: [] };

// The reply as it says what an edit does instead, with nothing left of what it was to do, or answered, or
// of whether it was finished.
function saying(
  { resolves: _resolves, answers: _answers, unfinished: _unfinished, ...reply }: Reply,
  { kind: _kind, said: _said, ...now }: Extract<ReplyChange, { kind: "edit" }>,
): Reply {
  return { ...reply, ...now };
}

// What the changes make of no replies, as a simpler model has it: of each id apart from the others,
// what's said under it, if anything, which only a change of that id changes.
function modelled(changes: readonly ReplyChange[]): Reply[] {
  const said = new Map<number, Reply>();

  for (const change of changes) {
    const id = change.kind === "add" ? change.reply.id : change.id;
    const now = said.get(id);

    if (change.kind === "delete") {
      if ([undefined, now?.body].includes(change.said)) {
        said.delete(id);
      }
    } else if (change.kind === "add") {
      said.set(id, now ?? change.reply);
    } else if (now !== undefined && now.body === change.said) {
      said.set(id, saying(now, change));
    }
  }

  return [1, 2, 3, 4].flatMap((id) => said.get(id) ?? []);
}

const writers = ["a", "b", "c"] as const;

type Writer = (typeof writers)[number];

// What each view writes, in turn, and which view sends what then, in the order it reaches the
// workspace: every write it hasn't heard is kept, from the first, up to one of them, as again where
// the answer was lost, or it only then heard of those before.
const sending = fc.record({
  writes: fc.record({
    a: fc.array(fc.array(replyChange, { maxLength: 3 }), { minLength: 1, maxLength: 4 }),
    b: fc.array(fc.array(replyChange, { maxLength: 3 }), { minLength: 1, maxLength: 4 }),
    c: fc.array(fc.array(replyChange, { maxLength: 3 }), { minLength: 1, maxLength: 4 }),
  }),
  sent: fc.array(
    fc.record({ writer: fc.constantFrom(...writers), heard: fc.nat(3), more: fc.nat(3) }),
    { maxLength: 12 },
  ),
});

type Sending = typeof sending extends fc.Arbitrary<infer Each> ? Each : never;

// Each time a view sends some of its writes, with their numbers, those before the first of which have
// all been sent, as a view sends no write without those it hasn't heard are kept.
function sendsOf({ writes, sent }: Sending) {
  const reached: Record<Writer, number> = { a: 0, b: 0, c: 0 };

  return sent.map(({ writer, heard, more }) => {
    const from = Math.min(heard, reached[writer]);

    const each = writes[writer]
      .map((changes, at) => ({ write: at + 1, changes }))
      .slice(from, from + more + 1);

    reached[writer] = Math.max(reached[writer], from + each.length);

    return { writer, writes: each };
  });
}

// What the workspace keeps once the writes have reached it, one after another.
function keptOnce(sent: readonly Parameters<typeof repliesWrittenBy>[1][]): KeptReplies {
  let now = none;

  for (const each of sent) {
    now = repliesWrittenBy(now, each) ?? now;
  }

  return now;
}

// The changes of each write, by its writer and its number, in the order each first reached the
// workspace.
function madeOnce(sent: ReturnType<typeof sendsOf>): Map<string, ReplyChange[]> {
  return new Map(
    sent.flatMap(({ writer, writes }) =>
      writes.map(({ write, changes }) => [`${writer}${write}`, changes] as const),
    ),
  );
}

test("the workspace keeps the replies as each of the views' writes makes them once, in the order they first reach it, however often each is sent, and how many of each view's it keeps", () => {
  fc.assert(
    fc.property(sending, (given) => {
      const sent = sendsOf(given);
      const now = keptOnce(sent);
      const made = madeOnce(sent);

      expect(now.replies).toStrictEqual(modelled([...made.values()].flat()));
      expect(
        writers.map((writer) => repliesToldIn(keepingReplies(now), writer)?.taken),
      ).toStrictEqual(
        writers.map((writer) => [...made.keys()].filter((each) => each.startsWith(writer)).length),
      );
    }),
  );
});

test("changes made one after another, or some of them first, come out the same, and leave what they're made of as it was", () => {
  fc.assert(
    fc.property(fc.array(replyChange), fc.array(replyChange), (first, second) => {
      const before = repliesChangedBy([], first);
      const asBefore = structuredClone(before);

      expect(repliesChangedBy(before, second)).toStrictEqual(modelled([...first, ...second]));
      expect(before).toStrictEqual(asBefore);
    }),
  );
});

test("writes the workspace keeps already, or none, have it keep nothing anew", () => {
  const now: KeptReplies = { replies: [replyOf()], taken: [["a", 2]] };

  const again = { write: 2, changes: [{ kind: "delete" as const, id: 1 }] };

  expect(repliesWrittenBy(now, { writer: "a", writes: [again] })).toBeUndefined();
  expect(repliesWrittenBy(now, { writer: "a", writes: [] })).toBeUndefined();
  expect(repliesWrittenBy(now, { writer: "b", writes: [again] })).toStrictEqual({
    replies: [],
    taken: [
      ["a", 2],
      ["b", 2],
    ],
  });
});

test("the workspace keeps the numbers of the last writes of the sixteen views that wrote last", () => {
  const views = Array.from({ length: 18 }, (_, at) => `view ${at}`);

  const now = keptOnce([
    ...views.map((writer) => ({ writer, writes: [{ write: 1, changes: [] }] })),
    { writer: "view 2", writes: [{ write: 2, changes: [] }] },
  ]);

  expect(now.taken).toStrictEqual([...views.slice(3).map((writer) => [writer, 1]), ["view 2", 2]]);
});

test("replies are read as they're kept, beside what else the workspace keeps, and as none where it keeps none", () => {
  const now: KeptReplies = { replies: [replyOf()], taken: [["a", 2]] };

  expect(keepingReplies(now)).toStrictEqual({ [key]: now });
  expect(repliesKeptIn({ ...keepingReplies(now), "better-diff.review": {} })).toStrictEqual(now);
  expect(repliesToldIn(keepingReplies(now), "a")).toStrictEqual({ taken: 2, replies: now.replies });
  expect(repliesToldIn(keepingReplies(now), "b")).toStrictEqual({ taken: 0, replies: now.replies });

  for (const nothing of [undefined, {}, { "better-diff.review": now }]) {
    expect(repliesKeptIn(nothing)).toStrictEqual(none);
  }
});

test("replies another version keeps that this one can't read aren't told of as none", () => {
  const later = { [key]: { replies: [{ ...replyOf(), id: "one" }], taken: [["later", 3]] } };

  expect(repliesKeptIn(later)).toBe("unreadable");
  expect(repliesToldIn(later, "later")).toBeUndefined();
});

test("a workspace has as many replies pending as it keeps, and none where they can't be read", () => {
  const replies = [replyOf(), replyOf({ id: 2 })];

  expect(repliesPendingIn(keepingReplies({ ...none, replies }))).toBe(2);
  expect(repliesPendingIn({})).toBe(0);
  expect(repliesPendingIn({ [key]: { replies: "later" } })).toBe(0);
});
