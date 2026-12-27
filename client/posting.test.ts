import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { Posting, Verdict } from "../shared/posting";
import {
  commentOn,
  place,
  placedComments,
  placedPending,
  placesOf,
  postable,
} from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import {
  attemptId,
  isAllPosted,
  isUnsettled,
  outcomeOf,
  postableOf,
  postButton,
  refusalOf,
} from "./posting";
import type { Outcome, PostableReview } from "./posting";

const { url } = threadsRead();

test("each comment is posted where it goes, or left with why, one that nothing's known of as unread, and none is lost", () => {
  fc.assert(
    fc.property(placedPending, (pending) => {
      const comments = pending.map(({ comment }) => comment);

      expect(
        postableOf({ comments, replies: [], message: "Hello" }, placesOf(pending), url),
      ).toStrictEqual({
        comments: pending.flatMap(({ comment, posted }) =>
          posted.map((at) => ({ comment, place: at })),
        ),
        replies: [],
        message: "Hello",
        left: pending.flatMap(({ left }) => left),
      });
    }),
  );
});

test("only the replies to the pull request's own threads are posted with it", () => {
  const other = replyOf({ id: 2, pullRequest: "https://github.com/octo/sample/pull/13" });
  const replies = [replyOf(), other, replyOf({ id: 3 })];

  expect(postableOf({ comments: [], replies, message: "" }, new Map(), url).replies).toStrictEqual([
    replyOf(),
    replyOf({ id: 3 }),
  ]);
});

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

function refusals(review: PostableReview, isOwn: boolean): unknown[] {
  return verdicts.map((verdict) => refusalOf(verdict, review, { isOwn }));
}

test("a review with nothing in it can only approve, though it has comments that can't be posted, or a message of whitespace", () => {
  const nothing = ["nothing", undefined, "nothing"];

  expect(refusals(postable(), false)).toStrictEqual(nothing);
  expect(refusals(postable({ left: ["unpushed"], message: " \n" }), false)).toStrictEqual(nothing);
});

test("a review with a comment, a reply or a message can be posted with any verdict", () => {
  const each = [
    postable({ comments: placedComments(1) }),
    postable({ replies: [replyOf()] }),
    postable({ message: "Hello" }),
  ];

  expect(each.map((review) => refusals(review, false))).toStrictEqual(
    each.map(() => [undefined, undefined, undefined]),
  );
});

test("the viewer's own pull request can only be commented on, once there's something to post", () => {
  expect(refusals(postable({ message: "Hello" }), true)).toStrictEqual([undefined, "own", "own"]);
  expect(refusals(postable(), true)).toStrictEqual(["nothing", "own", "own"]);
});

test("what's confirmed is the review as it was asked: another verdict, viewer, comment, place, reply or message, or one more left, asks again", () => {
  const review = postable({ comments: placedComments(1), replies: [replyOf()], message: "Hello" });

  const buttons = [
    postButton("COMMENT", review, "ada"),
    postButton("APPROVE", review, "ada"),
    postButton("COMMENT", review, "grace"),
    postButton("COMMENT", { ...review, comments: placedComments(2) }, "ada"),
    postButton(
      "COMMENT",
      { ...review, comments: [{ comment: commentOn({ body: "How?" }), place }] },
      "ada",
    ),
    postButton(
      "COMMENT",
      { ...review, comments: [{ comment: commentOn(), place: { ...place, line: 2 } }] },
      "ada",
    ),
    postButton("COMMENT", { ...review, replies: [replyOf({ body: "Not yet" })] }, "ada"),
    postButton("COMMENT", { ...review, message: "Hello again" }, "ada"),
    postButton("COMMENT", { ...review, left: ["unpushed"] }, "ada"),
  ];

  expect(new Set(buttons).size).toBe(buttons.length);
  expect(postButton("COMMENT", structuredClone(review), "ada")).toBe(buttons[0]);
  expect(buttons[0]).toMatch(/^review:post:/u);
});

const posted: Posting = { kind: "posted", url, comments: 1, replies: 0, left: [] };

test("what came of posting is what the server answers, or that it didn't, and why", async () => {
  await expect(
    outcomeOf(async () => {
      await Promise.resolve();

      return posted;
    }),
  ).resolves.toBe(posted);

  const post = vi
    .fn<() => Promise<Posting>>()
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockRejectedValueOnce("Timed out");

  await expect(outcomeOf(post)).resolves.toStrictEqual({ kind: "lost", reason: "Disconnected" });
  await expect(outcomeOf(post)).resolves.toStrictEqual({ kind: "lost", reason: "Timed out" });
});

function stopped(why: Extract<Posting, { kind: "stopped" }>["why"]): Posting {
  return { kind: "stopped", why, url: null };
}

test("a review may have been posted only where no answer came of it, or the server can't tell yet", () => {
  const unsettled: Outcome[] = [{ kind: "lost", reason: "Disconnected" }, stopped("unsettled")];

  const settled: Outcome[] = [
    posted,
    stopped("pending"),
    stopped("elsewhere"),
    stopped("missing"),
    stopped("changed"),
    stopped("tooFast"),
    { kind: "missing" },
    { kind: "signedOut" },
    { kind: "refused", reason: "Not yours" },
    { kind: "unanswered", reason: "Offline" },
  ];

  expect(unsettled.map(isUnsettled)).toStrictEqual(unsettled.map(() => true));
  expect(settled.map(isUnsettled)).toStrictEqual(settled.map(() => false));
});

test("all of a review is posted once it is, with none of its comments left, by the server or before", () => {
  const review = postable({ comments: placedComments(1) });

  expect(isAllPosted(posted, review)).toBe(true);
  expect(isAllPosted(posted, { ...review, left: ["gone"] })).toBe(false);
  expect(isAllPosted({ ...posted, left: ["posted"] }, review)).toBe(false);
  expect(isAllPosted(stopped("changed"), review)).toBe(false);
});

test("each attempt has an ID of its own, of digits its RPC takes", () => {
  const ids = Array.from({ length: 50 }, () => attemptId());

  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => !/^[\da-f]{32}$/u.test(id))).toStrictEqual([]);
});
