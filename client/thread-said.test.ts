import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { ThreadChange, ThreadPlace } from "../shared/pull-threads";
import { pullThread, threadComment } from "../test/pull-threads";
import {
  authorOf,
  commentStart,
  hiddenSaid,
  isBy,
  lastReply,
  markOf,
  pageOf,
  isLockedTo,
  resolvedSaid,
  resolveIcon,
  resolveLabel,
  starterOf,
  threadLabel,
  threadStart,
} from "./thread-said";

test("a thread's called by who started it, a comment by who wrote it, and either is by ghost once their account's gone", () => {
  const thread = pullThread({
    comments: [threadComment({ author: "grace" }), threadComment({ author: "ada" })],
  });

  const gone = pullThread({ comments: [threadComment({ author: null })] });

  expect([threadLabel(thread), starterOf(thread)]).toStrictEqual([
    "Review thread by grace",
    "grace",
  ]);
  expect([threadLabel(gone), authorOf({ author: null })]).toStrictEqual([
    "Review thread by ghost",
    "ghost",
  ]);
  expect(authorOf({ author: "ada" })).toBe("ada");
});

test("a resolved thread says who resolved it, where GitHub says, and its button unresolves it", () => {
  expect(resolvedSaid({ resolvedBy: "ada" })).toBe("Resolved by ada");
  expect(resolvedSaid({ resolvedBy: null })).toBe("Resolved");
  expect([true, false].map((isResolved) => resolveLabel({ isResolved }))).toStrictEqual([
    "Unresolve",
    "Resolve",
  ]);
  expect([true, false].map((isResolved) => resolveIcon({ isResolved }))).toStrictEqual([
    "CircleDot",
    "CircleCheck",
  ]);
});

test("a thread can't be replied to for its conversation being locked only where it is, and the viewer can't", () => {
  const { unread } = { unread: undefined };
  const [locked, open] = [{ isLocked: true }, { isLocked: false }];

  expect(isLockedTo({ canReply: false }, locked)).toBe(true);
  expect([
    isLockedTo({ canReply: true }, locked),
    isLockedTo({ canReply: false }, open),
    isLockedTo({ canReply: false }, unread),
  ]).toStrictEqual([false, false, false]);
});

const { position } = pullThread();
const nowhere = { ...position, now: null };
const { unplaced } = { unplaced: undefined };
const on: ThreadPlace = { kind: "lines", on: [{ path: "a.txt", side: "new", line: 1 }] };

// What a thread's marked as whose lines have been changed or removed, by what.
function marks(by: ThreadChange["by"], was: ThreadChange["was"]): (string | undefined)[] {
  return (["changed", "removed"] as const).map((how) =>
    markOf(
      { isOutdated: true, position: nowhere },
      { kind: "lines", on: [], change: { how, by, instead: [], was } },
      true,
    ),
  );
}

test("a thread's marked Outdated only where GitHub says it is, and it's on no line there any more", () => {
  expect(markOf({ isOutdated: true, position: nowhere }, unplaced, false)).toBe("Outdated");
  expect(markOf({ isOutdated: true, position: nowhere }, on, false)).toBe("Outdated");
  expect(markOf({ isOutdated: true, position }, unplaced, false)).toBeUndefined();
  expect(markOf({ isOutdated: false, position: nowhere }, unplaced, false)).toBeUndefined();
});

test("a thread GitHub says is outdated, though its lines are here as they were, is marked as changed there while commits are missing, as those have changed them", () => {
  const gone: ThreadPlace = { kind: "nowhere", why: "gone", path: "a.txt" };

  expect(markOf({ isOutdated: true, position: nowhere }, on, true)).toBe(
    "Changed on GitHub, not here yet",
  );
  expect(markOf({ isOutdated: true, position: nowhere }, gone, true)).toBe("Outdated");
  expect(markOf({ isOutdated: true, position: nowhere }, unplaced, true)).toBe("Outdated");
  expect(markOf({ isOutdated: true, position }, on, true)).toBeUndefined();
  expect(markOf({ isOutdated: false, position: nowhere }, on, true)).toBeUndefined();
});

test("a thread whose lines were changed or removed since is marked so, rather than Outdated, by how many there were, or by what's still to be done with the change", () => {
  const line = { text: "a", isKept: false };

  expect(marks(null, [line])).toStrictEqual(["Line changed", "Line removed"]);
  expect(marks(null, [line, line])).toStrictEqual(["Lines changed", "Lines removed"]);
  expect(marks("uncommitted", [line])).toStrictEqual([
    "Changed, not committed",
    "Removed, not committed",
  ]);
  expect(marks("unpushed", [line, line])).toStrictEqual([
    "Changed, not pushed",
    "Removed, not pushed",
  ]);
  expect(new Set(marks("unpulled", [line]))).toStrictEqual(
    new Set(["Changed on GitHub, not here yet"]),
  );
});

test("a thread whose file has changed since it was sent, though its lines haven't, is marked so, rather than Outdated, by what's still to be done with that", () => {
  const files = [
    { ...on, file: "uncommitted" },
    { ...on, file: "unpushed" },
    { kind: "nowhere", why: "file", path: "a.txt", file: "unpushed" },
  ] as const;

  expect(
    files.map((place) => markOf({ isOutdated: true, position: nowhere }, place, true)),
  ).toStrictEqual([
    "File changed, not committed",
    "File changed, not pushed",
    "File changed, not pushed",
  ]);
});

test("a thread without a comment, as GitHub gives none, is by ghost, and says nothing", () => {
  const empty = { comments: [] };

  expect([starterOf(empty), threadStart(empty), pageOf(empty)]).toStrictEqual(["ghost", "", ""]);
});

test("a thread's page is its first comment's", () => {
  const comments = [threadComment({ url: "one" }), threadComment({ url: "two" })];

  expect(pageOf({ comments })).toBe("one");
});

test("the start of a thread is the words its first comment starts with, on one line, or that it's hidden, and why", () => {
  const word = fc.string({ unit: fc.constantFrom("a", "é", "7"), minLength: 1, maxLength: 8 });
  const space = fc.constantFrom(" ", "\n", "\r\n", "\t", "\n\n");

  fc.assert(
    fc.property(fc.array(fc.tuple(space, word), { maxLength: 8 }), space, (words, end) => {
      const body = words.flat().join("") + end;

      expect(threadStart({ comments: [threadComment({ body }), threadComment()] })).toBe(
        words.map(([, each]) => each).join(" "),
      );
    }),
  );
  expect(threadStart({ comments: [threadComment({ body: "Buy now", hidden: "spam" })] })).toBe(
    hiddenSaid("spam"),
  );
  expect(hiddenSaid("spam")).toBe("Hidden as spam");
});

test("the start of a comment is what it says as text, without Markdown's marks", () => {
  expect(
    commentStart(threadComment({ body: "Use **`SCAN`**, or [a set](https://redis.io)" })),
  ).toBe("Use SCAN, or a set");
  expect(commentStart(threadComment({ hidden: "spam" }))).toBe("Hidden as spam");
});

test("the last answer to a thread is its last comment after the first that GitHub shows, or where it hides them all, the last", () => {
  const first = threadComment();
  const said = threadComment({ id: "c2" });
  const spam = threadComment({ hidden: "spam" });
  const hidden = threadComment({ id: "c3", hidden: "spam" });

  expect(lastReply({ comments: [first, said] })).toBe(said);
  expect(lastReply({ comments: [first, said, hidden] })).toBe(said);
  expect(
    [[], [spam], [spam, spam]].map((before) => lastReply({ comments: [first, ...before, hidden] })),
  ).toStrictEqual([hidden, hidden, hidden]);
  expect(lastReply({ comments: [first] })).toBeUndefined();
});

test("the start of a thread leaves out what no line has room for", () => {
  const long = threadStart({ comments: [threadComment({ body: `  ${"a".repeat(100_000)}` })] });

  expect(long).toBe("a".repeat(200));
});

test("a comment's the viewer's only where they wrote it, once it's known who they are", () => {
  expect(isBy({ author: "ada" }, "ada")).toBe(true);
  expect(isBy({ author: "grace" }, "ada")).toBe(false);
  expect(isBy({ author: null })).toBe(false);
});
