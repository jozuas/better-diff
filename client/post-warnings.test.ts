import { expect, test } from "vitest";

import type { ThreadChange } from "../shared/pull-threads";
import { postable } from "../test/posting";
import { pullThread } from "../test/pull-threads";
import { postWarnings } from "./post-warnings";
import type { PostFacts } from "./post-warnings";

const { apart: unknown } = { apart: undefined };

const { unsaved: none } = { unsaved: undefined };

function warnings({
  state = "open",
  left = [],
  resolving = [],
  ...given
}: Partial<Omit<PostFacts, "read" | "review">> & {
  state?: PostFacts["read"]["state"];
  left?: PostFacts["review"]["left"];
  resolving?: PostFacts["review"]["resolving"];
}): string[] {
  return postWarnings({
    read: { state, head: "fe724fbd00aa" },
    verdict: "APPROVE",
    review: postable({ left, resolving }),
    apart: unknown,
    number: 12,
    messageTo: none,
    unsaved: none,
    threads: [],
    ...given,
  });
}

test("the question asked before a review's posted warns of a pull request that isn't open any more", () => {
  expect(warnings({ state: "open" })).toStrictEqual([]);
  expect(warnings({ state: "merged" })).toStrictEqual(["It's merged already"]);
  expect(warnings({ state: "closed" })).toStrictEqual(["It's closed"]);
});

test("the question asked before a review's posted says how many comments it leaves pending, where it does", () => {
  expect(warnings({ left: [1] })).toStrictEqual(["1 comment can't be posted and stays pending"]);
  expect(warnings({ state: "merged", left: [1, 2] })).toStrictEqual([
    "It's merged already",
    "2 comments can't be posted and stay pending",
  ]);
});

test("the question asked before a review's posted says which commit it's of, where that's past what's here to read, by what the review does", () => {
  const apart = { behind: 1, ahead: 0 };

  expect(warnings({ apart })).toStrictEqual([
    "Approves fe724fb, 1 commit newer than what you've read",
  ]);

  for (const verdict of ["COMMENT", "REQUEST_CHANGES"] as const) {
    expect(warnings({ apart: { ...apart, behind: 3 }, verdict })).toStrictEqual([
      "Reviews fe724fb, 3 commits newer than what you've read",
    ]);
  }
});

test("the question asked before a review's posted says how many commits aren't pushed yet, after which commit it's of, and before what it leaves", () => {
  expect(warnings({ apart: { behind: 0, ahead: 0 } })).toStrictEqual([]);
  expect(warnings({ apart: null })).toStrictEqual([]);
  expect(warnings({ apart: { behind: 0, ahead: 1 } })).toStrictEqual(["1 commit isn't pushed yet"]);
  expect(warnings({ state: "closed", apart: { behind: 1, ahead: 2 }, left: [1] })).toStrictEqual([
    "It's closed",
    "Approves fe724fb, 1 commit newer than what you've read",
    "2 commits aren't pushed yet",
    "1 comment can't be posted and stays pending",
  ]);
});

test("the question asked before a review's posted says first whom its message was written to, where that's another", () => {
  expect(warnings({ messageTo: 12 })).toStrictEqual([]);
  expect(warnings({ messageTo: "agent", apart: { behind: 1, ahead: 0 } })).toStrictEqual([
    "With your message to an agent",
    "Approves fe724fb, 1 commit newer than what you've read",
  ]);
  expect(warnings({ messageTo: 7, state: "closed" })).toStrictEqual([
    "It's closed",
    "With your message to #7",
  ]);
});

test("the question asked before a review's posted says which threads it resolves are changed only here, beside the commits that aren't pushed, and what's still being written before what stays unresolved", () => {
  const resolving = [
    { thread: "t1", by: undefined },
    { thread: "t2", by: "grace" },
  ];

  const change: ThreadChange = { how: "changed", by: "uncommitted", instead: [], was: [] };

  expect(
    warnings({
      apart: { behind: 0, ahead: 1 },
      resolving,
      left: [1],
      threads: [{ thread: pullThread(), place: { kind: "lines", on: [], change } }],
      unsaved: {
        writing: { target: { path: "a.txt", side: "new", line: 1 }, id: undefined, where: "line" },
        text: "Hm",
      },
    }),
  ).toStrictEqual([
    "1 commit isn't pushed yet",
    "1 thread you're resolving is changed only here: commit and push first",
    "1 comment can't be posted and stays pending",
    "1 comment you're still writing isn't part of it",
    "1 thread won't be resolved: grace has written since",
  ]);
});

test("the question asked before a review's posted says last which threads its replies won't resolve, though they were to", () => {
  const resolving = [
    { thread: "t1", by: "grace" },
    { thread: "t2", by: undefined },
  ];

  expect(warnings({ left: [1], resolving })).toStrictEqual([
    "1 comment can't be posted and stays pending",
    "1 thread won't be resolved: grace has written since",
  ]);
});
