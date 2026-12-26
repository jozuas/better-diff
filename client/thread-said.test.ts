import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import {
  authorOf,
  hiddenSaid,
  isGone,
  pageOf,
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

test("a thread's marked Outdated only where GitHub says it is, and it's on no line there any more", () => {
  const { position } = pullThread();
  const nowhere = { ...position, now: null };

  expect(isGone({ isOutdated: true, position: nowhere })).toBe(true);
  expect(isGone({ isOutdated: true, position })).toBe(false);
  expect(isGone({ isOutdated: false, position: nowhere })).toBe(false);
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
  const word = fc.string({ unit: fc.constantFrom("a", "é", "`", "*"), minLength: 1, maxLength: 8 });
  const space = fc.constantFrom(" ", "\n", "\r\n", "\t", "\n\n    ");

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

test("the start of a thread leaves out what no line has room for", () => {
  const long = threadStart({ comments: [threadComment({ body: `  ${"a".repeat(100_000)}` })] });

  expect(long).toBe("a".repeat(200));
});
