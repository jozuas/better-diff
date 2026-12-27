import { expect, test } from "vitest";

import { commentOn, place, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { noticesOf, postStateOf, unreadState } from "./post-state";
import type { PostState } from "./post-state";
import { checkingSaid } from "./posting-progress";
import type { ReviewNotice } from "./posting-told";

type Readiness = Parameters<typeof postStateOf>[0];

const pending = { comments: [commentOn()], replies: [replyOf()], message: "Hello" };

const { unchecked } = { unchecked: undefined };

const settled = { settled: "settled", unchecked } as const;

// What's known of a pull request that can be posted to, with the comment on its first line, but for
// what's given.
function readiness(given: Partial<Readiness> = {}): Readiness {
  return {
    pullRequest,
    read: threadsRead(),
    ...settled,
    places: new Map([[1, { kind: "postable", place, isWhole: true }]]),
    unplaced: undefined,
    ...given,
  };
}

test("once it's known where the comments go, and that nothing's left of an earlier try, the review can be posted", () => {
  expect(postStateOf(readiness(), pending)).toStrictEqual({
    kind: "ready",
    review: postable({
      comments: [{ comment: commentOn(), place }],
      replies: [replyOf()],
      message: "Hello",
    }),
  });
});

function stop(given: Partial<Readiness>): ReviewNotice {
  const state = postStateOf(readiness(given), pending);

  if (state.kind !== "stopped") {
    throw new Error("Nothing keeps it from being posted.");
  }

  return state.notice;
}

const url = "https://github.com/octo/sample/pull/12#pullrequestreview-1";

test("nothing's posted while the viewer has a review pending on GitHub, with a link to it, whatever else keeps it from being", () => {
  const read = threadsRead({ pending: url });

  const said = {
    severity: "warning",
    said: "You have a review pending on pull request #12 on GitHub. Submit or discard it there before you post another.",
    url,
  };

  expect(stop({ read })).toStrictEqual(said);
  expect(stop({ read, settled: "checking", places: null })).toStrictEqual(said);
});

test("nothing's posted until it's known whether an earlier try was, which the review says is awaited", () => {
  expect(stop({ settled: "checking", places: null })).toStrictEqual({
    severity: "waiting",
    said: "GitHub didn't answer. Checking whether your review got there: this can take two minutes.",
  });
  expect(stop({ settled: "checking", unchecked: { kind: "missing" } }).said).toMatch(
    /^Can't check whether your review got there\. GitHub's CLI isn't installed\./u,
  );
  expect(stop({ settled: "unasked", places: null })).toStrictEqual({
    severity: "warning",
    said: "Couldn't find out what came of the last review posted, so nothing can be posted yet. Better Diff is trying again.",
  });
});

test("nothing's posted to the viewer's own pull request while its conversation is locked, which the verdicts say of someone else's", () => {
  expect(stop({ read: threadsRead({ isLocked: true, isOwn: true }) })).toStrictEqual({
    severity: "warning",
    said: "The conversation is locked, so nothing can be posted to #12.",
  });
  expect(
    [{ isLocked: true }, { isOwn: true }, { isLocked: true, isOwn: true, canWrite: true }].map(
      (given) => postStateOf(readiness({ read: threadsRead(given) }), pending).kind,
    ),
  ).toStrictEqual(["ready", "ready", "ready"]);
});

test("nothing's posted while the pull request's commits aren't here, and why they couldn't be fetched is said, where it's known, with what tries again", () => {
  expect(stop({ places: null })).toStrictEqual({
    severity: "warning",
    said: "Nothing can be posted until the commits of pull request #12 are here.",
    retries: true,
  });
  expect(
    stop({ places: null, read: threadsRead({ unfetched: "Could not resolve host" }) }),
  ).toStrictEqual({
    severity: "warning",
    said: "Nothing can be posted until the commits of pull request #12 are here. They couldn't be fetched.",
    reason: "Could not resolve host",
    retries: true,
  });
});

const { places: unknown } = { places: undefined };

test("nothing's posted where it can't be found where the comments go, and it says why, with what tries again", () => {
  expect(stop({ places: unknown, unplaced: "Timed out" })).toStrictEqual({
    severity: "warning",
    said: "Couldn't find where the comments go on pull request #12, so nothing can be posted.",
    reason: "Timed out",
    retries: true,
  });
});

test("while it isn't known yet where the comments go, or whether an earlier try was posted, it's being found out", () => {
  expect(postStateOf(readiness({ places: unknown }), pending)).toStrictEqual({ kind: "finding" });
  expect(postStateOf(readiness({ settled: "asking" }), pending)).toStrictEqual({
    kind: "finding",
  });
});

test("nothing's posted until the pull request's read, and where it couldn't be, it says why, with what tries again, and the page to go to, if there's one", () => {
  const page = "https://github.com/orgs/acme/sso";
  const { failure: none } = { failure: undefined };

  expect(unreadState(pullRequest, none, settled)).toStrictEqual({ kind: "finding" });
  expect(unreadState(pullRequest, { kind: "missing" }, settled)).toStrictEqual({
    kind: "stopped",
    notice: {
      severity: "warning",
      said: "GitHub's CLI isn't installed, so nothing can be posted.",
      retries: true,
    },
  });
  expect(unreadState(pullRequest, { kind: "unauthorized", url: page }, settled)).toMatchObject({
    notice: {
      said: "Your sign-in to GitHub needs to be authorized for this organization, so nothing can be posted.",
      url: page,
    },
  });
});

test("until the pull request's read, though it can't be, it's said that it's being found out whether an earlier try was posted, or why that can't be", () => {
  const failure = { kind: "signedOut" } as const;

  expect(
    [unchecked, failure].map((each) =>
      unreadState(pullRequest, failure, { settled: "checking", unchecked: each }),
    ),
  ).toStrictEqual(
    [unchecked, failure].map((each) => ({
      kind: "stopped",
      notice: checkingSaid(pullRequest, each),
    })),
  );
});

const last: ReviewNotice = { severity: "warning", said: "Nothing was posted." };

test("the review says what came of the last try, over what keeps it from being posted", () => {
  const notice: ReviewNotice = { severity: "waiting", said: "Checking." };
  const stopped: PostState = { kind: "stopped", notice };
  const ready: PostState = { kind: "ready", review: postable() };
  const { last: none } = { last: undefined };

  expect(noticesOf(stopped, last)).toStrictEqual([last, notice]);
  expect([noticesOf(ready, last), noticesOf({ kind: "finding" }, last)]).toStrictEqual([
    [last],
    [last],
  ]);
  expect([noticesOf(ready, none), noticesOf(stopped, none)]).toStrictEqual([[], [notice]]);
});

test("what kept the last try from posting only until GitHub's read again isn't said with what does now", () => {
  const notice: ReviewNotice = { severity: "waiting", said: "Checking." };
  const signedOut = { ...last, isUntilRead: true };

  expect(noticesOf({ kind: "stopped", notice }, signedOut)).toStrictEqual([notice]);
  expect(noticesOf({ kind: "finding" }, signedOut)).toStrictEqual([signedOut]);
});
