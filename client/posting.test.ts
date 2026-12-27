import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { Posting, Verdict } from "../shared/posting";
import type { Reply } from "../shared/replies";
import { placedComments, placedPending, placesOf, postable } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { attemptId, endPosting, outcomeOf, postableOf, refusalOf, withTyped } from "./posting";
import type { Outcome, PostableReview } from "./posting";

const read = threadsRead();
const { url } = read;

test("each comment that's finished is posted where it goes, or left, as one that nothing's known of is", () => {
  fc.assert(
    fc.property(placedPending, (all) => {
      const pending = all.filter(({ comment }) => comment.unfinished === undefined);
      const comments = all.map(({ comment }) => comment);

      expect(
        postableOf({ comments, replies: [], message: "Hello" }, placesOf(all), read),
      ).toStrictEqual({
        comments: pending.flatMap(({ comment, posted }) =>
          posted.map((at) => ({ comment, place: at })),
        ),
        replies: [],
        resolving: [],
        message: "Hello",
        left: pending.filter(({ posted }) => posted.length === 0).map(({ comment }) => comment.id),
        strays: [],
      });
    }),
  );
});

test("only the replies to the pull request's own threads that are finished are posted with it", () => {
  const other = replyOf({ id: 2, pullRequest: "https://github.com/octo/sample/pull/13" });
  const replies = [replyOf(), other, replyOf({ id: 3 }), replyOf({ id: 4, unfinished: true })];

  expect(postableOf({ comments: [], replies, message: "" }, new Map(), read).replies).toStrictEqual(
    [replyOf(), replyOf({ id: 3 })],
  );
});

test("a reply whose thread the pull request no longer has isn't posted, nor resolves anything, but is left", () => {
  const other = "https://github.com/octo/sample/pull/13";

  const replies = [
    replyOf({ id: 1, thread: "gone", resolves: ["c1"] }),
    replyOf({ id: 2 }),
    replyOf({ id: 3, thread: "gone", unfinished: true }),
    replyOf({ id: 4, thread: "gone", pullRequest: other }),
  ];

  expect(postableOf({ comments: [], replies, message: "" }, new Map(), read)).toStrictEqual(
    postable({ replies: [replyOf({ id: 2 })], strays: [1] }),
  );
});

// The threads a review of the replies resolves.
function resolving(replies: readonly Reply[]): PostableReview["resolving"] {
  return postableOf({ comments: [], replies, message: "" }, new Map(), read).resolving;
}

test("a review posted resolves the threads that the replies posted with it are to", () => {
  const other = replyOf({
    pullRequest: "https://github.com/octo/sample/pull/13",
    resolves: ["c1"],
  });

  const replies = [replyOf({ id: 2, resolves: ["c1"] }), replyOf({ id: 3 })];

  expect(resolving(replies)).toStrictEqual([{ thread: "t1", by: undefined }]);
  expect(resolving([other])).toStrictEqual([]);
});

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

function refusals(review: PostableReview, isLocked = false, canWrite = false): unknown[] {
  return verdicts.map((verdict) => refusalOf(verdict, review, { isLocked, canWrite }));
}

test("a review with nothing in it can only approve, though it has comments that can't be posted, or a message of whitespace", () => {
  const nothing = ["nothing", undefined, "nothing"];

  expect(refusals(postable())).toStrictEqual(nothing);
  expect(refusals(postable({ left: [1], message: " \n" }))).toStrictEqual(nothing);
});

test("a review with a comment, a reply or a message can be posted with any verdict", () => {
  const each = [
    postable({ comments: placedComments(1) }),
    postable({ replies: [replyOf()] }),
    postable({ message: "Hello" }),
  ];

  expect(each.map((review) => refusals(review))).toStrictEqual(
    each.map(() => [undefined, undefined, undefined]),
  );
});

test("a pull request whose conversation is locked takes no verdict, whatever there is to post, but from those who can write to its repository", () => {
  const locked = ["locked", "locked", "locked"];

  expect(refusals(postable({ message: "Hello" }), true)).toStrictEqual(locked);
  expect(refusals(postable(), true)).toStrictEqual(locked);
  expect(refusals(postable(), true, true)).toStrictEqual(["nothing", undefined, "nothing"]);
});

type Unresolved = Extract<Posting, { kind: "posted" }>["unresolved"];

const posted: Posting = {
  kind: "posted",
  url,
  comments: 1,
  replies: 0,
  left: [],
  resolved: 0,
  unresolved: [],
};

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

const review = postable({ comments: placedComments(1) });

// What's done once an attempt to post the review comes to that, in order.
function doneAfter(outcome: Outcome, given = review): unknown[] {
  const done: unknown[] = [];

  const isOver = endPosting(
    outcome,
    { attempt: "a1", review: given },
    {
      onUnsettled: (attempt) => {
        done.push(["unsettled", attempt]);
      },
      onPosted: () => {
        done.push("posted");
      },
      onClose: () => {
        done.push("closed");
      },
    },
  );

  expect(isOver).toBe(done.includes("closed"));

  return done;
}

test("a review that may have been posted is asked about, by its attempt where no answer came of that, and else by the one the server found", () => {
  expect(doneAfter({ kind: "lost", reason: "Disconnected" })).toStrictEqual([["unsettled", "a1"]]);
  expect(doneAfter(stopped("unsettled"))).toStrictEqual([["unsettled", null]]);
});

test("a review that wasn't posted stays open as it is", () => {
  const settled: Outcome[] = [
    stopped("pending"),
    stopped("elsewhere"),
    stopped("missing"),
    stopped("changed"),
    stopped("tooFast"),
    { kind: "missing" },
    { kind: "signedOut" },
    { kind: "refused", reason: "Not yours" },
    { kind: "limited", reason: "API rate limit exceeded" },
    { kind: "failed", reason: "gh: HTTP 502" },
    { kind: "unanswered", reason: "Offline" },
  ];

  expect(settled.map((outcome) => doneAfter(outcome))).toStrictEqual(settled.map(() => []));
});

test("the review closes once it's posted, with nothing of it left, by the server or before, or written since, nor a thread it was to resolve", () => {
  expect(doneAfter(posted)).toStrictEqual(["posted", "closed"]);
  expect(doneAfter(posted, { ...review, left: [2] })).toStrictEqual(["posted"]);
  expect(doneAfter(posted, { ...review, strays: [2] })).toStrictEqual(["posted"]);

  const unresolved: Unresolved = [{ thread: "t1", why: { kind: "written", by: "grace" } }];
  const some = [{ left: ["posted" as const] }, { unresolved }, { since: "changed" as const }];

  expect(some.map((each) => doneAfter({ ...posted, ...each }))).toStrictEqual(
    some.map(() => ["posted"]),
  );
});

test("what's typed as the review's posted that the server hadn't heard of is written since, whether what was posted is gone from the message yet or not", () => {
  const hm = postable({ message: "Hm" });
  const added = { ...posted, since: "added" };
  const changed: Outcome = { ...posted, since: "changed" };
  const messages = ["", "Hm", "Hm, and", "and", " "];

  expect(messages.map((message) => withTyped(posted, hm, message))).toStrictEqual([
    posted,
    posted,
    added,
    added,
    added,
  ]);
  expect(withTyped(changed, hm, "Another")).toStrictEqual(changed);
  expect(withTyped(stopped("changed"), hm, "Hm, and")).toStrictEqual(stopped("changed"));
});

test("each attempt has an ID of its own, of digits its RPC takes", () => {
  const ids = Array.from({ length: 50 }, () => attemptId());

  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => !/^[\da-f]{32}$/u.test(id))).toStrictEqual([]);
});
