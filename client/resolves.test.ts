import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Reply } from "../shared/replies";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { isResolvable, isToResolve, replyNote, toResolveBy, writtenSaid } from "./resolves";
import type { ToResolve } from "./resolves";

const first = threadComment({ author: "grace" });

test("a reply can resolve its thread while the viewer may, and it isn't resolved", () => {
  expect(isResolvable(pullThread())).toBe(true);
  expect(isResolvable(pullThread({ isResolved: true }))).toBe(false);
  expect(isResolvable(pullThread({ canResolve: false }))).toBe(false);
});

// The pull request that ada reads, whose thread has those comments after its first.
function readWith(...comments: Partial<ReturnType<typeof threadComment>>[]) {
  const thread = pullThread({ comments: [first, ...comments.map(threadComment)] });

  return threadsRead({ threads: [pullThread({ id: "t0" }), thread] });
}

const resolving = replyOf({ resolves: ["c1"] });

test("a reply that's to resolve its thread says so, until someone else writes in it, and then why it won't", () => {
  const resolves = { said: "Resolves once posted", isWarning: false };
  const stays = { said: "Won't resolve: eve has written since", isWarning: true };

  expect(replyNote(resolving, readWith())).toStrictEqual(resolves);
  expect(replyNote(resolving, readWith({ id: "c2", author: "ada" }))).toStrictEqual(resolves);
  expect(replyNote(resolving, readWith({ id: "c2", author: "eve", hidden: "spam" }))).toStrictEqual(
    resolves,
  );
  expect(
    replyNote(resolving, readWith({ id: "c2", author: "grace" }, { id: "c3", author: "eve" })),
  ).toStrictEqual(stays);
  expect(replyNote(resolving, readWith({ id: "c2", author: null }))).toMatchObject({
    said: "Won't resolve: ghost has written since",
  });
});

test("a reply is to resolve its thread where that was asked for, and nobody else has written in it since, as far as it's read", () => {
  const { reply: none, read: unread } = { reply: undefined, read: undefined };
  const since = readWith({ id: "c2", author: "eve" });

  expect(isToResolve(resolving, readWith())).toBe(true);
  expect([
    isToResolve(resolving, since),
    isToResolve(replyOf(), readWith()),
    isToResolve(none, readWith()),
    isToResolve(resolving, unread),
  ]).toStrictEqual([false, false, false, false]);
});

test("a reply whose thread's gone says so, and what to do with it, whether or not it was to resolve that", () => {
  const says = {
    said: "Its thread was deleted. Put it in your message, or delete it",
    isWarning: true,
  };

  for (const threads of [[], [pullThread({ id: "t0" })]]) {
    expect(replyNote(resolving, threadsRead({ threads }))).toStrictEqual(says);
    expect(replyNote(replyOf(), threadsRead({ threads }))).toStrictEqual(says);
  }
});

test("a reply says nothing of its thread where it's not to resolve it, or that's resolved already", () => {
  expect(replyNote(replyOf(), readWith())).toBeUndefined();
  expect(
    replyNote(resolving, threadsRead({ threads: [pullThread({ isResolved: true })] })),
  ).toBeUndefined();
});

const { by: nobody } = { by: undefined };

// What a reply can have of resolving its thread, whose second comment is eve's, and who has written in
// that since then, where it's to.
const resolvings: { given: Partial<Reply>; says: Pick<ToResolve, "by">[] }[] = [
  { given: { resolves: ["c1"] }, says: [{ by: "eve" }] },
  { given: { resolves: ["c1", "c2"] }, says: [{ by: nobody }] },
  { given: {}, says: [] },
];

test("each thread's resolved once, as the last reply that's to resolve it has it, whatever others say", () => {
  const comments = [first, threadComment({ id: "c2", author: "eve" })];
  const read = threadsRead({ threads: ["t1", "t2"].map((id) => pullThread({ id, comments })) });

  const replies = fc.array(
    fc.record({
      thread: fc.constantFrom("t1", "t2", "gone"),
      resolving: fc.constantFrom(...resolvings),
    }),
  );

  fc.assert(
    fc.property(replies, (each) => {
      const last = new Map(
        each.flatMap(({ thread, resolving: { says } }) => says.map(({ by }) => [thread, by])),
      );

      last.delete("gone");

      const pending = each.map(({ thread, resolving: { given } }, at) =>
        replyOf({ id: at + 1, thread, ...given }),
      );

      const resolved = toResolveBy(pending, read).map(({ thread, by }) => [thread, by] as const);

      expect(resolved).toHaveLength(last.size);
      expect(new Map(resolved)).toStrictEqual(last);
    }),
  );
});

test("who has written since is named", () => {
  expect(writtenSaid("grace")).toBe("grace has written since");
});
