import { expect, test } from "vitest";

import { unpostable } from "../shared/posting";
import type { Posting, Verdict } from "../shared/posting";
import { placedComments, place, postable, pullRequest } from "../test/posting";
import { replyOf } from "../test/replies";
import type { Outcome, PostableReview } from "./posting";
import {
  leftLabel,
  messageText,
  noticeAfter,
  placeNote,
  postQuestion,
  refusalSaid,
  toldOf,
  verdictLabel,
} from "./posting-said";

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

test("beside a comment that can't be posted, the review says why, by each reason", () => {
  expect(unpostable.options.map((why) => placeNote({ kind: "not", why }))).toStrictEqual([
    "Can't be posted, as its line is no longer in its diffs",
    "Can't be posted, as its diffs couldn't be read",
    "Can't be posted, as its line isn't committed",
    "Can't be posted, as its line isn't pushed",
    "Can't be posted, as the pull request has changed its line since",
    "Can't be posted, as the pull request's base doesn't have its line",
    "Can't be posted, as the pull request's diff doesn't show its line",
    "Can't be posted, as it's posted already",
  ]);
});

test("beside a comment that can be posted, the review says only that it goes on the last of its lines alone, where it does", () => {
  const places = new Map([[1, { kind: "postable", place, isWhole: true } as const]]);

  expect(placeNote({ kind: "postable", place, isWhole: false })).toBe(
    "Goes on the last of its lines alone",
  );
  expect(placeNote(places.get(1))).toBeUndefined();
  expect(placeNote(places.get(2))).toBeUndefined();
});

test("each verdict is called as GitHub calls it", () => {
  expect(verdicts.map(verdictLabel)).toStrictEqual(["Comment", "Approve", "Request changes"]);
});

function questions(review: PostableReview): string[] {
  return verdicts.map((verdict) => postQuestion(verdict, review, "ada"));
}

test("what's asked before a review's posted says how many of what are posted, and who as", () => {
  expect(questions(postable({ comments: placedComments(3) }))).toStrictEqual([
    "Confirm: post 3 comments as ada?",
    "Confirm: approve with 3 comments as ada?",
    "Confirm: request changes with 3 comments as ada?",
  ]);
  expect(questions(postable({ comments: placedComments(1), replies: [replyOf()] }))).toStrictEqual([
    "Confirm: post 1 comment and 1 reply as ada?",
    "Confirm: approve with 1 comment and 1 reply as ada?",
    "Confirm: request changes with 1 comment and 1 reply as ada?",
  ]);
  expect(
    questions(
      postable({
        comments: placedComments(2),
        replies: [replyOf(), replyOf({ id: 2 })],
        message: "Hello",
      }),
    )[0],
  ).toBe("Confirm: post 2 comments, 2 replies and the message as ada?");
  expect(questions(postable({ message: "Hello" }))[0]).toBe("Confirm: post the message as ada?");
});

test("an approval alone asks for only that, though it leaves comments, or has a message of whitespace", () => {
  expect(questions(postable({ left: ["gone"], message: " " }))[1]).toBe("Confirm: approve as ada?");
});

test("a verdict that can't be chosen says why", () => {
  expect([refusalSaid("own"), refusalSaid("nothing")]).toStrictEqual([
    "It's your own",
    "Nothing to post",
  ]);
});

test("the menu says how many comments can't be posted, where any can't", () => {
  expect([0, 1, 2].map(leftLabel)).toStrictEqual([
    undefined,
    "1 comment can't be posted",
    "2 comments can't be posted",
  ]);
});

test("the box for the message says it's for the agent, for the pull request too where there's one, and for that alone with no comment to send an agent", () => {
  const prompt = "Please address this code review.";
  const label = "Message for the agent or pull request #12";
  const { pullRequest: none } = { pullRequest: undefined };

  expect([
    messageText(none, true),
    messageText(none, false),
    messageText(pullRequest, true),
    messageText(pullRequest, false),
  ]).toStrictEqual([
    { label: "Message for the agent", hint: prompt },
    { label: "Message for the agent", hint: prompt },
    { label, hint: prompt },
    { label, hint: "Message for pull request #12" },
  ]);
});

const url = "https://github.com/octo/sample/pull/12#pullrequestreview-1";

function told(outcome: Outcome, verdict: Verdict, review = postable()) {
  return toldOf(outcome, { pullRequest, verdict, review });
}

test("once a review's posted, it says what was, as the server counts it, by each verdict", () => {
  const posted: Posting = { kind: "posted", url, comments: 3, replies: 1, left: [] };
  const review = postable({ comments: placedComments(3), replies: [replyOf()] });

  expect(told(posted, "COMMENT", review)).toStrictEqual({
    said: "Posted 3 comments and 1 reply to pull request #12.",
    url,
    variant: "success",
  });
  expect(told(posted, "APPROVE", review).said).toBe(
    "Approved pull request #12 with 3 comments and 1 reply.",
  );
  expect(told(posted, "REQUEST_CHANGES", { ...review, message: "Hello" }).said).toBe(
    "Requested changes to pull request #12 with 3 comments, 1 reply and the message.",
  );
});

test("once a review with nothing else is posted, it says only the verdict", () => {
  const posted: Posting = { kind: "posted", url, comments: 0, replies: 0, left: [] };

  expect(verdicts.map((verdict) => told(posted, verdict).said)).toStrictEqual([
    "Nothing was posted.",
    "Approved pull request #12.",
    "Requested changes to pull request #12.",
  ]);
});

test("once some of a review's posted, it says how many comments weren't, and why, of those that couldn't be and those the server left", () => {
  const posted: Posting = { kind: "posted", url, comments: 1, replies: 0, left: ["posted"] };
  const left = ["posted", "unpushed", "outside", "outside"] as const;

  expect(told(posted, "COMMENT", postable({ comments: placedComments(1), left })).said).toBe(
    [
      "Posted 1 comment to pull request #12.",
      "1 comment wasn't, as its line isn't pushed.",
      "2 comments weren't, as the pull request's diff doesn't show their lines.",
      "2 comments weren't, as they're posted already.",
    ].join(" "),
  );
});

test("each reason several comments can't be posted is said of them all", () => {
  const posted: Posting = { kind: "posted", url, comments: 0, replies: 0, left: [] };
  const left = unpostable.options.flatMap((why) => [why, why]);

  expect(told(posted, "APPROVE", postable({ left })).said).toBe(
    [
      "Approved pull request #12.",
      "2 comments weren't, as their lines are no longer in their diffs.",
      "2 comments weren't, as their diffs couldn't be read.",
      "2 comments weren't, as their lines aren't committed.",
      "2 comments weren't, as their lines aren't pushed.",
      "2 comments weren't, as the pull request has changed their lines since.",
      "2 comments weren't, as the pull request's base doesn't have their lines.",
      "2 comments weren't, as the pull request's diff doesn't show their lines.",
      "2 comments weren't, as they're posted already.",
    ].join(" "),
  );
});

test("where something stopped it, it says what, and what to do, with the page to go to for it", () => {
  const whys = ["pending", "elsewhere", "missing", "changed", "unsettled", "tooFast"] as const;

  expect(
    whys.map((why) => told({ kind: "stopped", why, url: null }, "COMMENT").said),
  ).toStrictEqual([
    "Nothing was posted, as you have a review pending on pull request #12 on GitHub. Submit or discard it there first.",
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review.",
    "Nothing was posted, as the commits of pull request #12 aren't here, and couldn't be fetched. Try again once GitHub can be reached.",
    "Nothing was posted, as pull request #12, or the files here, changed meanwhile. Look at where the comments go now, and post them again.",
    "It isn't known yet whether the review, or one before it, was posted. Better Diff is finding out, and posts nothing twice.",
    "Nothing was posted, as GitHub refuses reviews that follow each other this fast. Try again in a few minutes.",
  ]);
  expect(told({ kind: "stopped", why: "pending", url }, "COMMENT")).toMatchObject({
    url,
    variant: "warning",
  });
  expect(told({ kind: "stopped", why: "pending", url: null }, "COMMENT").url).toBeUndefined();
});

test("where GitHub couldn't be asked, or refused, nothing was posted, and it says why, and what to do", () => {
  const failures: Outcome[] = [
    { kind: "missing" },
    { kind: "signedOut" },
    { kind: "refused", reason: "The conversation is locked" },
    { kind: "unanswered", reason: "Offline" },
  ];

  expect(failures.map((failure) => told(failure, "COMMENT"))).toStrictEqual(
    [
      "Nothing was posted. Install GitHub's CLI, `gh`, to post to pull request #12.",
      "Nothing was posted. Sign in with `gh auth login --hostname github.com` to post to pull request #12.",
      "Nothing was posted, as GitHub refused the review: The conversation is locked",
      "Nothing was posted, as GitHub couldn't be reached: Offline",
    ].map((said) => ({ said, url: undefined, variant: "error" })),
  );
});

const lost: Outcome = { kind: "lost", reason: "Disconnected" };

test("where the host didn't answer, it says the review may have been posted, that it's being found out, and that nothing's posted twice, rather than that it failed", () => {
  expect(told(lost, "COMMENT")).toStrictEqual({
    said: "It isn't known yet whether the review was posted. Better Diff is finding out, and posts nothing twice. The host didn't answer: Disconnected",
    url: undefined,
    variant: "warning",
  });
});

test("the review goes on saying why it wasn't posted, but not that it was, or may have been", () => {
  const notice = { said: "Nothing was posted.", url };
  const posted: Posting = { kind: "posted", url, comments: 1, replies: 0, left: ["gone"] };

  expect(noticeAfter({ kind: "stopped", why: "changed", url: null }, notice)).toBe(notice);
  expect(noticeAfter({ kind: "missing" }, notice)).toBe(notice);
  const unsettled: Posting = { kind: "stopped", why: "unsettled", url: null };

  expect([posted, unsettled, lost].map((outcome) => noticeAfter(outcome, notice))).toStrictEqual([
    undefined,
    undefined,
    undefined,
  ]);
});
