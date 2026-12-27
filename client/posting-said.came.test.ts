import { expect, test } from "vitest";

import type { Posting, Verdict } from "../shared/posting";
import { placedComments, postable, pullRequest } from "../test/posting";
import { replyOf } from "../test/replies";
import type { Outcome } from "./posting";
import { cameSaid, toldOf, unreadSaid } from "./posting-said";

const url = "https://github.com/octo/sample/pull/12#pullrequestreview-1";

function told(outcome: Outcome, verdict: Verdict = "COMMENT", review = postable(), isSent = false) {
  return toldOf(outcome, { pullRequest, verdict, review, into: "main", isSent });
}

const posted: Posting = {
  kind: "posted",
  url,
  comments: 3,
  replies: 1,
  left: [],
  resolved: 0,
  unresolved: [],
};

test("once a review's posted, it says what was, as the server counts it, by each verdict, and a toast says where too", () => {
  const review = postable({ comments: placedComments(3), replies: [replyOf()] });

  expect(told(posted, "COMMENT", review)).toStrictEqual({
    severity: "done",
    said: "Posted 3 comments and 1 reply.",
    toast: "Posted 3 comments and 1 reply to pull request #12.",
    url,
    left: [],
    strays: [],
    unresolved: [],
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

  expect(told(some, "COMMENT", postable({ comments, left: [8, 9] }))).toStrictEqual({
    severity: "warning",
    said: "Posted 1 comment. 3 comments are still pending: each says why below.",
    toast:
      "Posted 1 comment to pull request #12. 3 comments are still pending: the review says why.",
    url,
    left: [8, 9],
    strays: [],
    unresolved: [],
  });
  expect(told(some, "COMMENT", postable({ comments }))).toMatchObject({
    severity: "warning",
    said: "Posted 1 comment. 1 comment is still pending: it says why below.",
    toast: "Posted 1 comment to pull request #12. 1 comment is still pending: the review says why.",
    left: [],
  });
});

test("once some of a review's posted, it says how many replies are still pending too, as their threads are gone", () => {
  const one: Posting = { ...posted, comments: 1, replies: 0 };

  expect(told(one, "COMMENT", postable({ strays: [3] }))).toMatchObject({
    severity: "warning",
    said: "Posted 1 comment. 1 reply is still pending: it says why below.",
    toast: "Posted 1 comment to pull request #12. 1 reply is still pending: the review says why.",
    strays: [3],
  });
  expect(told(one, "COMMENT", postable({ left: [8], strays: [3] }))).toMatchObject({
    said: "Posted 1 comment. 1 comment and 1 reply are still pending: each says why below.",
  });
});

test("once a review's posted, it says that what's been written in its message since is still there, with nothing to look at for it, and that the message was posted as it was, where it's been changed", () => {
  const hello = postable({ comments: placedComments(3), message: "Hello" });
  const two: Posting = { ...posted, comments: 2, replies: 0 };

  expect(told({ ...two, since: "added" }, "COMMENT", hello)).toMatchObject({
    severity: "done",
    said: "Posted 2 comments and your message. What you've written since is still here.",
    toast:
      "Posted 2 comments and your message to pull request #12. What you've written since is still in the review.",
  });
  expect(told({ ...two, since: "changed", left: ["posted"] }, "APPROVE", hello)).toMatchObject({
    severity: "warning",
    said: "Approved with 2 comments and your message as it was. What you've changed it to is still here. 1 comment is still pending: it says why below.",
    toast:
      "Approved pull request #12 with 2 comments and your message as it was. What you've changed it to is still in the review. 1 comment is still pending: the review says why.",
  });
  expect(told({ ...two, since: "added" })?.said).toBe(
    "Posted 2 comments. What you've written since is still here.",
  );
});

// A thread someone wrote in before it was to be resolved.
const stays: Extract<Posting, { kind: "posted" }>["unresolved"] = [
  { thread: "t2", why: { kind: "written", by: "grace" } },
];

test("once a review's posted, it says how many threads it resolved, and as something to look at, which it didn't", () => {
  const replied: Posting = { ...posted, comments: 0, replies: 2, resolved: 2 };

  expect(told(replied)).toMatchObject({
    severity: "done",
    said: "Posted 2 replies, and resolved 2 threads.",
    toast: "Posted 2 replies to pull request #12, and resolved 2 threads.",
  });
  expect(told({ ...replied, resolved: 1, unresolved: stays, left: ["posted"] })).toMatchObject({
    severity: "warning",
    said: "Posted 2 replies, and resolved 1 thread. 1 comment is still pending: it says why below. 1 thread wasn't resolved: grace has written since.",
    toast:
      "Posted 2 replies to pull request #12, and resolved 1 thread. 1 comment is still pending: the review says why. 1 thread wasn't resolved: grace has written since.",
    unresolved: ["t2"],
  });
  expect(told({ ...replied, resolved: 0, unresolved: stays })?.severity).toBe("warning");
});

test("where something stopped it, it says what, and what to do, with the page to go to for it", () => {
  const whys = ["pending", "elsewhere", "missing", "changed", "edited", "tooFast"] as const;

  expect(whys.map((why) => told({ kind: "stopped", why, url: null })?.said)).toStrictEqual([
    "Nothing was posted, as you have a review pending on pull request #12 on GitHub. Submit or discard it there first.",
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review, or has.",
    "Nothing was posted, as the commits of pull request #12 aren't here, and couldn't be fetched. Try again once GitHub can be reached.",
    "Nothing was posted, as pull request #12, or the files here, changed meanwhile. Look at where the comments go now, and post them again.",
    "Nothing was posted, as the review was changed meanwhile. Look it over, and post it again.",
    "GitHub is limiting how fast you post. Nothing was posted: try again in a few minutes.",
  ]);

  const pending = told({ kind: "stopped", why: "pending", url });

  expect(pending).toMatchObject({ severity: "warning", url, isUntilRead: true });
  expect(pending?.toast).toBe(pending?.said);
  expect(told({ kind: "stopped", why: "changed", url: null })).toMatchObject({
    url: undefined,
    isUntilRead: false,
  });
});

test("where the review was sent to an agent as it was to be posted, it says so, and not that it was changed", () => {
  const [edited, changed] = (["edited", "changed"] as const).map((why) =>
    told({ kind: "stopped", why, url: null }, "COMMENT", postable(), true),
  );

  expect(edited).toMatchObject({
    severity: "warning",
    said: "Nothing was posted, as the review was sent to an agent meanwhile.",
  });
  expect(changed?.said).toContain("or the files here, changed meanwhile");
});

test("where GitHub couldn't be asked, or not as who's signed in, nothing was posted, and it says why, and what to do", () => {
  const failures: Outcome[] = [
    { kind: "missing" },
    { kind: "signedOut" },
    { kind: "unauthorized", url },
  ];

  const said = [
    "Nothing was posted. Install GitHub's CLI, `gh`, to post to pull request #12.",
    "Nothing was posted. Sign in with `gh auth login --hostname github.com` to post to pull request #12.",
    "Nothing was posted. Authorize your sign-in to GitHub for this organization to post to pull request #12.",
  ];

  const each = failures.map((failure) => told(failure));

  expect(each).toMatchObject(said.map((one) => ({ severity: "error", said: one, toast: one })));
  expect(each.map((one) => one?.isUntilRead)).toStrictEqual([true, true, true]);
  expect(each.map((one) => one?.url)).toStrictEqual([undefined, undefined, url]);
});

test("where the pull request couldn't be read as it's to be asked whether to post to it, it says why, and what to do, as where it couldn't be posted to, until it's read again", () => {
  const reason = "Could not resolve host";
  const signedOut = { kind: "signedOut" } as const;
  const unanswered = { kind: "unanswered", reason } as const;

  expect(unreadSaid(signedOut, pullRequest)).toStrictEqual(told(signedOut));
  expect(unreadSaid(unanswered, pullRequest)).toStrictEqual({
    ...told(unanswered),
    isUntilRead: true,
  });
  expect(unreadSaid({ kind: "refused", reason: "Not Found" }, pullRequest)).toStrictEqual({
    severity: "error",
    said: "Nothing was posted: GitHub doesn't show you #12.",
    toast: "Nothing was posted: GitHub doesn't show you #12.",
    reason: "Not Found",
    isUntilRead: true,
  });
});

test("where GitHub refused the review, it says so, and then what GitHub says, as a toast does in one", () => {
  expect(told({ kind: "refused", reason: "Validation failed" })).toStrictEqual({
    severity: "error",
    said: "Nothing was posted, as GitHub refused the review.",
    toast: "Nothing was posted, as GitHub refused the review: Validation failed",
    reason: "Validation failed",
  });
});

test("where GitHub couldn't do what it was asked, nothing was posted, and it says why, and when to try again, and then what GitHub says", () => {
  const reason = "gh: HTTP 502";

  expect(
    (["limited", "failed", "unanswered"] as const).map((kind) => told({ kind, reason })),
  ).toStrictEqual(
    [
      "Nothing was posted: GitHub is limiting how often you can ask. Try again later.",
      "Nothing was posted: GitHub had an error. Try again later.",
      "Nothing was posted: GitHub couldn't be reached. Try again.",
    ].map((said) => ({ severity: "error", said, toast: said, reason })),
  );
});

test("where GitHub has no place for a comment's line, or its file, it says whose where there's one, and else that GitHub doesn't say, and what to do", () => {
  const reasons = [
    "Pull request review thread line could not be resolved",
    "Path could not be resolved",
    "The outline could not be resolved",
  ];

  function refused(comments: number): (string | undefined)[] {
    const review = postable({ comments: placedComments(comments) });

    return reasons.map((reason) => told({ kind: "refused", reason }, "COMMENT", review)?.said);
  }

  const one = "GitHub refused the comment's line, a.txt:1. Nothing was posted.";

  const several =
    "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted: delete the one it may be, or send the review to an agent instead.";

  const other = "Nothing was posted, as GitHub refused the review.";

  expect([refused(0), refused(1), refused(2)]).toStrictEqual([
    [several, several, other],
    [one, one, other],
    [several, several, other],
  ]);
  expect(reasons.map((reason) => told({ kind: "refused", reason })?.into)).toStrictEqual([
    "main",
    "main",
    undefined,
  ]);
});

test("where GitHub refused a reply for its thread, it says that that was deleted, and not what GitHub calls it", () => {
  const says = "Could not resolve to a node with the global id of";

  const said = ["PRRT_1", "PRR_1"].map(
    (id) => told({ kind: "refused", reason: `${says} '${id}'` })?.said,
  );

  expect(said).toStrictEqual([
    "Nothing was posted, as a thread you reply to was deleted meanwhile. The rest can be posted again.",
    "Nothing was posted, as GitHub refused the review.",
  ]);
});

test("where it isn't known whether the review was posted, nothing's said to have come of it yet", () => {
  expect([
    told({ kind: "lost", reason: "Disconnected" }),
    told({ kind: "stopped", why: "unsettled", url: null }),
  ]).toStrictEqual([undefined, undefined]);
});

test("once it's known what came of a try GitHub didn't answer, it says what got there, by its verdict", () => {
  const came = { kind: "posted" as const, comments: 2, replies: 1, resolved: 0, unresolved: [] };

  expect(cameSaid({ ...came, verdict: "COMMENT", hasMessage: true }, pullRequest)).toStrictEqual({
    severity: "done",
    said: "It got there: posted 2 comments, 1 reply and your message.",
    toast: "Your review got to pull request #12: posted 2 comments, 1 reply and your message.",
    unresolved: [],
  });
  expect(
    cameSaid({ ...came, verdict: "REQUEST_CHANGES", hasMessage: false }, pullRequest).said,
  ).toBe("It got there: requested changes with 2 comments and 1 reply.");
});

test("once it's known what came of a try GitHub didn't answer, it says that what's been written in its message since is still there", () => {
  const came = {
    kind: "posted" as const,
    verdict: "COMMENT" as const,
    comments: 1,
    replies: 0,
    hasMessage: true,
    resolved: 0,
    unresolved: [],
  };

  expect(cameSaid({ ...came, since: "added" }, pullRequest)).toMatchObject({
    severity: "done",
    said: "It got there: posted 1 comment and your message. What you've written since is still here.",
    toast:
      "Your review got to pull request #12: posted 1 comment and your message. What you've written since is still in the review.",
  });
  expect(cameSaid({ ...came, since: "changed" }, pullRequest).said).toBe(
    "It got there: posted 1 comment and your message as it was. What you've changed it to is still here.",
  );
});

test("once it's known what came of a try GitHub didn't answer, it says which threads it resolved, and which it didn't", () => {
  const came = {
    kind: "posted",
    verdict: "COMMENT",
    comments: 0,
    replies: 2,
    hasMessage: false,
    resolved: 1,
    unresolved: stays,
  } as const;

  expect(cameSaid({ ...came, unresolved: [...stays] }, pullRequest)).toStrictEqual({
    severity: "warning",
    said: "It got there: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    toast:
      "Your review got to pull request #12: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    unresolved: ["t2"],
  });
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
