import { expect, test } from "vitest";

import { commentOn, place, placedComments, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { noneUnfinished } from "../test/review-parts";
import type { Whose } from "./destinations";
import { questionOf, refusalIn, toAsk } from "./post-question";
import type { PostQuestion, ToAsk } from "./post-question";
import type { PostState } from "./post-state";

function other(given: Parameters<typeof threadsRead>[0] = {}): Whose {
  return { kind: "other", pullRequest, read: threadsRead(given) };
}

const review = postable({ comments: placedComments(1), replies: [replyOf()], message: "Hello" });

const ready: PostState = { kind: "ready", review };

const finding: PostState = { kind: "finding" };

const stopped: PostState = { kind: "stopped", notice: { severity: "warning", said: "No." } };

// While nothing's being written.
const saved: Parameters<typeof toAsk>[3] = {
  written: "",
  apart: undefined,
  uncommitted: 0,
  messageTo: undefined,
  listedFor: [],
  unfinished: noneUnfinished,
  hasLate: false,
  threads: [],
};

function asked(asks: ToAsk): PostQuestion {
  if (asks === "never" || asks === "finding") {
    throw new Error("It asks nothing.");
  }

  return asks;
}

test("what's asked before the review's posted is what's posted, where, and who as, with what's warned of", () => {
  const merged = { ...review, left: [9] };

  expect(
    toAsk(other({ state: "merged" }), { kind: "ready", review: merged }, "APPROVE", saved),
  ).toMatchObject({
    said: "Approve octo/sample #12 with 1 comment, 1 reply and the message, as ada?",
    warnings: ["It's merged already", "1 comment can't be posted and stays pending"],
    verdict: "APPROVE",
    review: merged,
  });
});

test("what's asked warns of how far the pull request's commits and those here are apart, as it's another question once that is", () => {
  const head = other({ head: "4444dddd5555" });
  const near = asked(toAsk(head, ready, "APPROVE", { ...saved, apart: { behind: 0, ahead: 0 } }));
  const far = asked(toAsk(head, ready, "APPROVE", { ...saved, apart: { behind: 1, ahead: 1 } }));

  expect(near.warnings).toStrictEqual([]);
  expect(far.warnings).toStrictEqual([
    "Approves 4444ddd, 1 commit newer than what you've read",
    "1 commit isn't pushed yet",
  ]);
  expect(far.key).not.toBe(near.key);
});

test("what's asked says whom the message was written to, where that's another than the pull request", () => {
  expect(
    asked(toAsk(other(), ready, "COMMENT", { ...saved, messageTo: 12 })).warnings,
  ).toStrictEqual([]);
  expect(
    asked(toAsk(other(), ready, "COMMENT", { ...saved, messageTo: 13 })).warnings,
  ).toStrictEqual(["With your message to #13"]);
});

test("it's another question once anything that's posted, or that it says, or the pull request's commit, or what that's into, is another, or something's being written", () => {
  function keyOf(given: Partial<typeof review>, whose = other(), written = ""): string {
    return asked(
      toAsk(whose, { kind: "ready", review: { ...review, ...given } }, "COMMENT", {
        ...saved,
        written,
      }),
    ).key;
  }

  const keys = [
    keyOf({}),
    keyOf({ comments: placedComments(2) }),
    keyOf({ comments: [{ comment: commentOn({ body: "How?" }), place }] }),
    keyOf({ comments: [{ comment: commentOn(), place: { ...place, line: 2 } }] }),
    keyOf({ replies: [replyOf({ body: "Not yet" })] }),
    keyOf({ message: "Hello again" }),
    keyOf({ left: [9] }),
    keyOf({}, other({ viewer: "grace" })),
    keyOf({}, other({ head: "3333cccc" })),
    keyOf({}, other({ into: "next" })),
    keyOf({}, other({ state: "closed" })),
    keyOf({}, other(), "[1]"),
    asked(toAsk(other(), ready, "APPROVE", saved)).key,
  ];

  expect(new Set(keys).size).toBe(keys.length);
  expect(keyOf(structuredClone(review))).toBe(keys[0]);
});

test("it's the same question while files are changed here, though it says how many aren't committed", () => {
  const own: Whose = { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) };

  const [one, two] = [1, 2].map((uncommitted) =>
    asked(toAsk(own, ready, "COMMENT", { ...saved, uncommitted })),
  );

  expect([one?.warnings, two?.warnings]).toStrictEqual([
    ["1 file isn't committed"],
    ["2 files aren't committed"],
  ]);
  expect(two?.key).toBe(one?.key);
});

test("nothing's asked of a review that can't be posted", () => {
  expect([
    toAsk({ kind: "none" }, ready, "COMMENT", saved),
    toAsk({ kind: "unknown" }, finding, "COMMENT", saved),
    toAsk({ kind: "unread", pullRequest }, stopped, "COMMENT", saved),
    toAsk(other(), stopped, "COMMENT", saved),
    toAsk(other({ isLocked: true }), ready, "APPROVE", saved),
    toAsk(other({ isLocked: true }), finding, "APPROVE", saved),
    toAsk(other(), { kind: "ready", review: postable() }, "COMMENT", saved),
  ]).toStrictEqual(Array.from({ length: 7 }, () => "never"));
});

test("it isn't known yet what's to be asked while the pull request isn't read, or where the comments go", () => {
  expect(toAsk({ kind: "unread", pullRequest }, finding, "COMMENT", saved)).toBe("finding");
  expect(toAsk(other(), finding, "COMMENT", saved)).toBe("finding");
});

test("a verdict is refused for want of anything to post only once it's known what there is", () => {
  const nothing: PostState = { kind: "ready", review: postable() };

  expect([
    refusalIn(other(), nothing, "COMMENT"),
    refusalIn(other(), nothing, "APPROVE"),
    refusalIn(other(), finding, "COMMENT"),
    refusalIn(other({ isLocked: true }), finding, "COMMENT"),
    refusalIn(other({ isLocked: true, canWrite: true }), finding, "COMMENT"),
    refusalIn({ kind: "unread", pullRequest }, nothing, "COMMENT"),
  ]).toStrictEqual(["nothing", undefined, undefined, "locked", undefined, undefined]);
});

test("the question that shows is the one asked, while it's still the one to ask", () => {
  const question = asked(toAsk(other(), ready, "COMMENT", saved));
  const { shown: none } = { shown: undefined };

  expect(questionOf(question, question.key)).toBe(question);
  expect([
    questionOf(question, "another"),
    questionOf(question, none),
    questionOf("never", question.key),
    questionOf("finding", question.key),
    questionOf("never", none),
    questionOf("finding", none),
  ]).toStrictEqual(Array.from({ length: 6 }));
});
