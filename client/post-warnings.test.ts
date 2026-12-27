import { expect, test } from "vitest";

import type { ThreadChange } from "../shared/pull-threads";
import { postable } from "../test/posting";
import { pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { noneUnfinished } from "../test/review-parts";
import { postWarnings } from "./post-warnings";
import type { PostFacts } from "./post-warnings";

const { apart: unknown } = { apart: undefined };

const { addressee: none } = { addressee: undefined };

function warnings({
  state = "open",
  left = [],
  strays = [],
  resolving = [],
  replies = [],
  isOwn = false,
  ...given
}: Partial<Omit<PostFacts, "read" | "review">> & {
  state?: PostFacts["read"]["state"];
  left?: PostFacts["review"]["left"];
  strays?: PostFacts["review"]["strays"];
  resolving?: PostFacts["review"]["resolving"];
  replies?: PostFacts["review"]["replies"];
  isOwn?: boolean;
}): string[] {
  return postWarnings({
    read: { state, head: "fe724fbd00aa", isOwn },
    verdict: "APPROVE",
    review: postable({ left, strays, resolving, replies }),
    apart: unknown,
    uncommitted: 0,
    number: 12,
    messageTo: none,
    listedFor: [],
    unfinished: noneUnfinished,
    hasLate: false,
    threads: [],
    ...given,
  });
}

test("the question asked before a review's posted warns of a pull request that isn't open any more", () => {
  expect(warnings({ state: "open" })).toStrictEqual([]);
  expect(warnings({ state: "merged" })).toStrictEqual(["It's merged already"]);
  expect(warnings({ state: "closed" })).toStrictEqual(["It's closed"]);
});

test("the question asked before a review's posted says how many comments and replies it leaves pending, where it does", () => {
  expect(warnings({ left: [1] })).toStrictEqual(["1 comment can't be posted and stays pending"]);
  expect(warnings({ state: "merged", left: [1, 2] })).toStrictEqual([
    "It's merged already",
    "2 comments can't be posted and stay pending",
  ]);
  expect(warnings({ strays: [1] })).toStrictEqual(["1 reply can't be posted and stays pending"]);
  expect(warnings({ left: [1], strays: [1] })).toStrictEqual([
    "1 comment and 1 reply can't be posted and stay pending",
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

test("the question asked before a review's posted says that its commit is from before its commits were rewritten here, or that they were since on GitHub, by what the review does", () => {
  const here = { behind: 0, ahead: 2, rewritten: "here" } as const;
  const there = { behind: 3, ahead: 1, rewritten: "onGitHub" } as const;

  expect(warnings({ apart: here, verdict: "COMMENT" })).toStrictEqual([
    "Reviews fe724fb: what you've rewritten since isn't pushed yet",
  ]);
  expect(warnings({ apart: there })).toStrictEqual([
    "Approves fe724fb, rewritten on GitHub since what you've read",
    "1 commit isn't pushed yet",
  ]);
  expect(warnings({ apart: { ...there, behind: 0, ahead: 0 } })).toStrictEqual([
    "Approves fe724fb, rewritten on GitHub since what you've read",
  ]);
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

test("the question asked before a review's posted says which of what the review lists isn't part of it, by the pull request it's for", () => {
  expect(warnings({ left: [1], listedFor: ["7", "12"] })).toStrictEqual([
    "1 comment can't be posted and stays pending",
    "What's listed for #7 isn't part of it",
    "What's listed for #12 isn't part of it",
  ]);
});

const change: ThreadChange = { how: "changed", by: "uncommitted", instead: [], was: [] };

const answered = {
  replies: [replyOf({ thread: "t1" })],
  threads: [
    {
      thread: pullThread({ id: "t1" }),
      place: { kind: "lines" as const, on: [], change },
      path: "a.txt",
      target: { path: "a.txt", side: "new" as const, line: 3 },
    },
  ],
};

test("the question asked before a review of one's own pull request is posted says how many files aren't committed, and which threads it answers are changed only here, beside the commits that aren't pushed", () => {
  expect(
    warnings({
      ...answered,
      isOwn: true,
      apart: { behind: 0, ahead: 1 },
      uncommitted: 2,
      left: [1],
    }),
  ).toStrictEqual([
    "1 commit isn't pushed yet",
    "2 files aren't committed",
    "a.txt:3 is changed only here: commit and push first",
    "1 comment can't be posted and stays pending",
  ]);
  expect(warnings({ ...answered, isOwn: true })).toStrictEqual([
    "a.txt:3 is changed only here: commit and push first",
  ]);
});

test("the question asked before a review of someone else's pull request is posted says only which threads it resolves are changed only here, as the others aren't the viewer's to address", () => {
  expect(warnings({ ...answered, uncommitted: 2 })).toStrictEqual([]);
  expect(
    warnings({ ...answered, uncommitted: 2, resolving: [{ thread: "t1", by: undefined }] }),
  ).toStrictEqual(["a.txt:3 is changed only here: commit and push first"]);
});

test("the question asked before a review's posted says what's still being written before what stays unresolved", () => {
  expect(
    warnings({
      resolving: [{ thread: "t2", by: "grace" }],
      left: [1],
      unfinished: { ...noneUnfinished, comments: 1 },
    }),
  ).toStrictEqual([
    "1 comment can't be posted and stays pending",
    "1 comment you haven't finished isn't part of it",
    "1 thread won't be resolved: grace has written since",
  ]);
});

test("the question asked before a review's posted says that a message that came late isn't part of it", () => {
  expect(warnings({ hasLate: true, unfinished: { ...noneUnfinished, replies: 1 } })).toStrictEqual([
    "1 reply you haven't finished isn't part of it",
    "What's also written in another window isn't part of it",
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
