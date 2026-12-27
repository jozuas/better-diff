import { expect, test } from "vitest";

import { commentOn, place, placedComments, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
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

function asked(asks: ToAsk): PostQuestion {
  if (asks === "never" || asks === "finding") {
    throw new Error("It asks nothing.");
  }

  return asks;
}

test("what's asked before the review's posted is what's posted, where, and who as, with what's warned of", () => {
  const merged = { ...review, left: ["gone"] } as const;

  expect(
    toAsk(other({ state: "merged" }), { kind: "ready", review: merged }, "APPROVE", ""),
  ).toMatchObject({
    said: "Approve octo/sample #12 with 1 comment, 1 reply and the message, as ada?",
    warnings: ["It's merged already", "1 comment can't be posted and stays pending"],
    verdict: "APPROVE",
    review: merged,
  });
});

test("it's another question once anything that's posted, or that it says, or the pull request's commit, is another, or something's being written", () => {
  function keyOf(given: Partial<typeof review>, whose = other(), written = ""): string {
    return asked(
      toAsk(whose, { kind: "ready", review: { ...review, ...given } }, "COMMENT", written),
    ).key;
  }

  const keys = [
    keyOf({}),
    keyOf({ comments: placedComments(2) }),
    keyOf({ comments: [{ comment: commentOn({ body: "How?" }), place }] }),
    keyOf({ comments: [{ comment: commentOn(), place: { ...place, line: 2 } }] }),
    keyOf({ replies: [replyOf({ body: "Not yet" })] }),
    keyOf({ message: "Hello again" }),
    keyOf({ left: ["unpushed"] }),
    keyOf({}, other({ viewer: "grace" })),
    keyOf({}, other({ head: "3333cccc" })),
    keyOf({}, other({ state: "closed" })),
    keyOf({}, other(), "[1]"),
    asked(toAsk(other(), ready, "APPROVE", "")).key,
  ];

  expect(new Set(keys).size).toBe(keys.length);
  expect(keyOf(structuredClone(review))).toBe(keys[0]);
});

test("nothing's asked of a review that can't be posted", () => {
  expect([
    toAsk({ kind: "none" }, ready, "COMMENT", ""),
    toAsk({ kind: "unknown" }, finding, "COMMENT", ""),
    toAsk({ kind: "unread", pullRequest }, stopped, "COMMENT", ""),
    toAsk(other(), stopped, "COMMENT", ""),
    toAsk(other({ isLocked: true }), ready, "APPROVE", ""),
    toAsk(other({ isLocked: true }), finding, "APPROVE", ""),
    toAsk(other(), { kind: "ready", review: postable() }, "COMMENT", ""),
  ]).toStrictEqual(Array.from({ length: 7 }, () => "never"));
});

test("it isn't known yet what's to be asked while the pull request isn't read, or where the comments go", () => {
  expect(toAsk({ kind: "unread", pullRequest }, finding, "COMMENT", "")).toBe("finding");
  expect(toAsk(other(), finding, "COMMENT", "")).toBe("finding");
});

test("a verdict is refused for want of anything to post only once it's known what there is", () => {
  const nothing: PostState = { kind: "ready", review: postable() };

  expect([
    refusalIn(other(), nothing, "COMMENT"),
    refusalIn(other(), nothing, "APPROVE"),
    refusalIn(other(), finding, "COMMENT"),
    refusalIn(other({ isLocked: true }), finding, "COMMENT"),
    refusalIn({ kind: "unread", pullRequest }, nothing, "COMMENT"),
  ]).toStrictEqual(["nothing", undefined, undefined, "locked", undefined]);
});

test("the question that shows is the one asked, while it's still the one to ask", () => {
  const question = asked(toAsk(other(), ready, "COMMENT", ""));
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
