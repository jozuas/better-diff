import { expect, test } from "vitest";

import type { Posting, Verdict } from "../shared/posting";
import { placedComments, place, postable, pullRequest, unpostables } from "../test/posting";
import { replyOf } from "../test/replies";
import type { Outcome, PostableReview } from "./posting";
import {
  cameSaid,
  confirmLabel,
  messageText,
  placeNote,
  postingSaid,
  postLabel,
  postQuestion,
  progressSaid,
  refusalSaid,
  toldOf,
  verdictLabel,
} from "./posting-said";

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

test("beside a comment that can't be posted, the review says what to do about it, or why, but of one whose line is gone, as it says so of that", () => {
  expect(unpostables.map((why) => placeNote({ kind: "not", why }))).toStrictEqual([
    undefined,
    "Its diffs couldn't be read, so it can't be posted",
    "Commit and push its line to post it",
    "Push its line to post it",
    "Its line was changed on GitHub: pull to post it",
    "The pull request's base doesn't have its line",
    "GitHub takes comments only within three lines of a change",
    "It's posted already",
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

test("the button that asks to post the review says the verdict, or where it goes, and what confirms it says what it does", () => {
  const { verdict: none } = { verdict: undefined };

  expect(verdicts.map((verdict) => postLabel(pullRequest, verdict))).toStrictEqual([
    "Post comment\u2026",
    "Approve\u2026",
    "Request changes\u2026",
  ]);
  expect(postLabel(pullRequest, none)).toBe("Post to #12\u2026");
  expect(verdicts.map(confirmLabel)).toStrictEqual(["Post", "Approve", "Request changes"]);
});

function questions(review: PostableReview): string[] {
  return verdicts.map((verdict) => postQuestion(verdict, review, pullRequest, "ada"));
}

test("what's asked before a review's posted says how many of what are posted, where, and who as", () => {
  expect(questions(postable({ comments: placedComments(3) }))).toStrictEqual([
    "Post 3 comments to octo/sample #12, as ada?",
    "Approve octo/sample #12 with 3 comments, as ada?",
    "Request changes to octo/sample #12 with 3 comments, as ada?",
  ]);
  expect(questions(postable({ comments: placedComments(1), replies: [replyOf()] }))).toStrictEqual([
    "Post 1 comment and 1 reply to octo/sample #12, as ada?",
    "Approve octo/sample #12 with 1 comment and 1 reply, as ada?",
    "Request changes to octo/sample #12 with 1 comment and 1 reply, as ada?",
  ]);
  expect(
    questions(
      postable({
        comments: placedComments(2),
        replies: [replyOf(), replyOf({ id: 2 })],
        message: "Hello",
      }),
    )[1],
  ).toBe("Approve octo/sample #12 with 2 comments, 2 replies and the message, as ada?");
  expect(questions(postable({ message: "Hello" }))[0]).toBe(
    "Post the message to octo/sample #12, as ada?",
  );
});

test("an approval alone asks for only that, though it leaves comments, or has a message of whitespace", () => {
  expect(questions(postable({ left: ["gone"], message: " " }))[1]).toBe(
    "Approve octo/sample #12, as ada?",
  );
});

test("the review says why it can't be posted with a verdict", () => {
  expect([refusalSaid("locked"), refusalSaid("nothing")]).toStrictEqual([
    "The conversation is locked",
    "Needs a comment or a message",
  ]);
});

test("the box for the message says where it goes, and to an agent, what that's asked where it's left empty", () => {
  const { pullRequest: none } = { pullRequest: undefined };

  expect([messageText(none, "Please."), messageText(pullRequest, "Please.")]).toStrictEqual([
    { label: "Message for the agent", hint: "Please." },
    { label: "Message for pull request #12", hint: "Message for pull request #12" },
  ]);
});

const url = "https://github.com/octo/sample/pull/12#pullrequestreview-1";

function told(outcome: Outcome, verdict: Verdict = "COMMENT", review = postable()) {
  return toldOf(outcome, { pullRequest, verdict, review });
}

const posted: Posting = { kind: "posted", url, comments: 3, replies: 1, left: [] };

test("once a review's posted, it says what was, as the server counts it, by each verdict, and a toast says where too", () => {
  const review = postable({ comments: placedComments(3), replies: [replyOf()] });

  expect(told(posted, "COMMENT", review)).toStrictEqual({
    severity: "done",
    said: "Posted 3 comments and 1 reply.",
    toast: "Posted 3 comments and 1 reply to pull request #12.",
    url,
    left: 0,
  });
  expect(told(posted, "APPROVE", review)).toMatchObject({
    said: "Approved with 3 comments and 1 reply.",
    toast: "Approved pull request #12 with 3 comments and 1 reply.",
  });
  expect(told(posted, "REQUEST_CHANGES", { ...review, message: "Hello" })).toMatchObject({
    said: "Requested changes with 3 comments, 1 reply and your message.",
    toast: "Requested changes to pull request #12 with 3 comments, 1 reply and your message.",
  });
});

test("once a review with nothing else is posted, it says only the verdict", () => {
  const alone: Posting = { ...posted, comments: 0, replies: 0 };

  expect(
    (["APPROVE", "REQUEST_CHANGES"] as const).map((verdict) => told(alone, verdict)),
  ).toMatchObject([
    { said: "Approved.", toast: "Approved pull request #12." },
    { said: "Requested changes.", toast: "Requested changes to pull request #12." },
  ]);
});

test("once some of a review's posted, it says how many comments are still pending, of those that couldn't be and those the server left, and where it says why", () => {
  const some: Posting = { ...posted, comments: 1, replies: 0, left: ["posted"] };
  const comments = placedComments(2);

  expect(told(some, "COMMENT", postable({ comments, left: ["outside", "gone"] }))).toStrictEqual({
    severity: "warning",
    said: "Posted 1 comment. 3 comments are still pending: each says why below.",
    toast:
      "Posted 1 comment to pull request #12. 3 comments are still pending: the review says why.",
    url,
    left: 3,
  });
  expect(told(some, "COMMENT", postable({ comments }))).toMatchObject({
    severity: "warning",
    said: "Posted 1 comment. 1 comment is still pending: it says why below.",
    toast: "Posted 1 comment to pull request #12. 1 comment is still pending: the review says why.",
    left: 1,
  });
});

test("where something stopped it, it says what, and what to do, with the page to go to for it", () => {
  const whys = ["pending", "elsewhere", "missing", "changed", "tooFast"] as const;

  expect(whys.map((why) => told({ kind: "stopped", why, url: null })?.said)).toStrictEqual([
    "Nothing was posted, as you have a review pending on pull request #12 on GitHub. Submit or discard it there first.",
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review.",
    "Nothing was posted, as the commits of pull request #12 aren't here, and couldn't be fetched. Try again once GitHub can be reached.",
    "Nothing was posted, as pull request #12, or the files here, changed meanwhile. Look at where the comments go now, and post them again.",
    "GitHub is limiting how fast you post. Nothing was posted: try again in a few minutes.",
  ]);

  const pending = told({ kind: "stopped", why: "pending", url });

  expect(pending).toMatchObject({ severity: "warning", url, isOfPending: true });
  expect(pending?.toast).toBe(pending?.said);
  expect(told({ kind: "stopped", why: "changed", url: null })).toMatchObject({
    url: undefined,
    isOfPending: false,
  });
});

test("where GitHub couldn't be asked, or refused, nothing was posted, and it says why, and what to do", () => {
  const failures: Outcome[] = [
    { kind: "missing" },
    { kind: "signedOut" },
    { kind: "refused", reason: "Validation failed" },
    { kind: "unanswered", reason: "Offline" },
  ];

  expect(failures.map((failure) => told(failure))).toStrictEqual(
    [
      "Nothing was posted. Install GitHub's CLI, `gh`, to post to pull request #12.",
      "Nothing was posted. Sign in with `gh auth login --hostname github.com` to post to pull request #12.",
      "Nothing was posted, as GitHub refused the review: Validation failed",
      "Nothing was posted, as GitHub couldn't be reached: Offline",
    ].map((said) => ({ severity: "error", said, toast: said })),
  );
});

test("where GitHub has no place for a comment's line, or its file, which it says of none by name, it says so", () => {
  const refused = [
    "Pull request review thread line could not be resolved",
    "Path could not be resolved",
    "The outline could not be resolved",
  ].map((reason) => told({ kind: "refused", reason })?.said);

  const line =
    "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted.";

  expect(refused).toStrictEqual([
    line,
    line,
    "Nothing was posted, as GitHub refused the review: The outline could not be resolved",
  ]);
});

test("where it isn't known whether the review was posted, nothing's said to have come of it yet", () => {
  expect([
    told({ kind: "lost", reason: "Disconnected" }),
    told({ kind: "stopped", why: "unsettled", url: null }),
  ]).toStrictEqual([undefined, undefined]);
});

test("once it's known what came of a try GitHub didn't answer, it says what got there, by its verdict", () => {
  const came = { kind: "posted", comments: 2, replies: 1 } as const;

  expect(cameSaid({ ...came, verdict: "COMMENT", hasMessage: true }, pullRequest)).toStrictEqual({
    severity: "done",
    said: "It got there: posted 2 comments, 1 reply and your message.",
    toast: "Your review got to pull request #12: posted 2 comments, 1 reply and your message.",
  });
  expect(
    cameSaid({ ...came, verdict: "REQUEST_CHANGES", hasMessage: false }, pullRequest).said,
  ).toBe("It got there: requested changes with 2 comments and 1 reply.");
});

test("once it's known that a try GitHub didn't answer posted nothing, it says so, and where it isn't known, that it's over", () => {
  expect(cameSaid({ kind: "nothing" }, pullRequest)).toStrictEqual({
    severity: "warning",
    said: "It didn't get there, and nothing was posted.",
    toast: "Your review didn't get to pull request #12, and nothing was posted.",
  });

  const over = "It's settled: what's still pending here wasn't posted.";

  expect(cameSaid(null, pullRequest)).toStrictEqual({
    severity: "warning",
    said: over,
    toast: over,
  });
});

test("the bar says that the review's being posted, or that it's being found out whether it was, and else nothing", () => {
  const { pullRequest: none } = { pullRequest: undefined };

  expect(postingSaid(pullRequest)).toBe("Posting to #12\u2026");
  expect([
    progressSaid(pullRequest, { isPosting: true, settled: "checking" }),
    progressSaid(pullRequest, { isPosting: false, settled: "checking" }),
    progressSaid(pullRequest, { isPosting: false, settled: "settled" }),
    progressSaid(none, { isPosting: true, settled: "checking" }),
  ]).toStrictEqual([
    "Posting to #12\u2026",
    "Checking whether your review got to #12\u2026",
    undefined,
    undefined,
  ]);
});
