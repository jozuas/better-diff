import { expect, test } from "vitest";

import { commentOn, place, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { noticeOf, postStateOf } from "./post-state";
import type { PostState } from "./post-state";

type Readiness = Parameters<typeof postStateOf>[0];

const pending = { comments: [commentOn()], replies: [replyOf()], message: "Hello" };

// What's known of a pull request that can be posted to, with the comment on its first line, but for
// what's given.
function readiness(given: Partial<Readiness> = {}): Readiness {
  return {
    pullRequest,
    read: threadsRead(),
    isSettled: true,
    places: new Map([[1, { kind: "postable", place, isWhole: true }]]),
    unplaced: undefined,
    ...given,
  };
}

test("once it's known where the comments go, and that nothing's left of an earlier try, the review can be posted", () => {
  expect(postStateOf(readiness(), pending)).toStrictEqual({
    obstacle: undefined,
    review: postable({
      comments: [{ comment: commentOn(), place }],
      replies: [replyOf()],
      message: "Hello",
    }),
  });
});

function obstacle(given: Partial<Readiness>): PostState["obstacle"] {
  const state = postStateOf(readiness(given), pending);

  expect(state.review).toBeUndefined();

  return state.obstacle;
}

const url = "https://github.com/octo/sample/pull/12#pullrequestreview-1";

test("nothing's posted while the viewer has a review pending on GitHub, with a link to it, whatever else keeps it from being", () => {
  const read = threadsRead({ pending: url });

  const said = {
    said: "You have a review pending on pull request #12 on GitHub. Submit or discard it there before you post another.",
    url,
    passes: false,
  };

  expect(obstacle({ read })).toStrictEqual(said);
  expect(obstacle({ read, isSettled: false, places: null })).toStrictEqual(said);
});

test("nothing's posted until it's known whether an earlier try was", () => {
  expect(obstacle({ isSettled: false })).toStrictEqual({
    said: "Nothing can be posted until it's known whether the review last posted reached GitHub. Better Diff is finding out.",
    url: undefined,
    passes: false,
  });
});

test("nothing's posted while the pull request's commits aren't here, and why they couldn't be fetched is said, where it's known", () => {
  expect(obstacle({ places: null })).toStrictEqual({
    said: "Nothing can be posted until the commits of pull request #12 are here.",
    url: undefined,
    passes: false,
  });
  expect(
    obstacle({ places: null, read: threadsRead({ unfetched: "Could not resolve host" }) }),
  ).toMatchObject({
    said: "Nothing can be posted until the commits of pull request #12 are here. They couldn't be fetched: Could not resolve host",
  });
});

const { places: unknown } = { places: undefined };

test("nothing's posted where it can't be found where the comments go, and it says why", () => {
  expect(obstacle({ places: unknown, unplaced: "Timed out" })).toStrictEqual({
    said: "Couldn't find where the comments go on pull request #12, so nothing can be posted: Timed out",
    url: undefined,
    passes: false,
  });
});

test("while it isn't known yet where the comments go, or whether an earlier try was posted, it's said to be being found out", () => {
  const finding = { said: "Finding where the comments go…", url: undefined, passes: true };

  expect(obstacle({ places: unknown })).toStrictEqual(finding);
  expect(obstacle({ isSettled: unknown })).toStrictEqual(finding);
});

test("the review says what keeps it from being posted, or else what came of the last try, but not what passes by itself", () => {
  const last = { said: "Nothing was posted.", url: undefined };
  const { last: none } = { last: undefined };
  const stopped = postStateOf(readiness({ isSettled: false }), pending);
  const passing = postStateOf(readiness({ places: unknown }), pending);
  const ready = postStateOf(readiness(), pending);

  expect(noticeOf(stopped, last)).toBe(stopped.obstacle);
  expect([passing, ready].map((state) => noticeOf(state, last))).toStrictEqual([last, last]);
  expect([passing, ready].map((state) => noticeOf(state, none))).toStrictEqual([
    undefined,
    undefined,
  ]);
});
