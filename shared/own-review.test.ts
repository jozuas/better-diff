import { expect, test } from "vitest";

import { pullReview } from "../test/pull-reviews";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { ownReview } from "./own-review";
import type { PullReview, PullThread } from "./pull-threads";

// A thread with a comment by each, the first a minute after the hour given, and each other a minute
// after the one before it.
function thread(hour: number, ...authors: string[]): PullThread {
  return pullThread({
    comments: authors.map((author, at) => threadComment({ author, written: hour * 60 + at + 1 })),
  });
}

// The commit of the viewer's last review, where the reviews were submitted an hour apart, from the
// first hour.
function lastOf(
  reviews: readonly Partial<PullReview>[],
  threads: PullThread[] = [],
): string | undefined {
  const read = threadsRead({
    viewer: "ada",
    threads,
    reviews: reviews.map((review, at) =>
      pullReview({
        author: "ada",
        verdict: "commented",
        body: "",
        submitted: (at + 1) * 60,
        ...review,
      }),
    ),
  });

  return ownReview(read)?.commit;
}

test("the viewer's last review of a pull request is the last of theirs that says something of it", () => {
  expect([
    lastOf([]),
    lastOf([{ commit: "aa", body: "Fine" }]),
    lastOf([
      { commit: "aa", verdict: "approved" },
      { commit: "bb", author: "grace", verdict: "approved" },
      { commit: "cc", author: null, verdict: "approved" },
    ]),
    lastOf([
      { commit: "aa", verdict: "approved" },
      { commit: "bb", verdict: "changesRequested" },
    ]),
    lastOf([
      { commit: "aa", body: "Fine" },
      { commit: "bb", verdict: "dismissed" },
    ]),
  ]).toStrictEqual([undefined, "aa", "aa", "bb", "bb"]);
});

test("a review that's only replies to others' threads, or to the viewer's own, isn't one", () => {
  const reviews = [{ commit: "aa", verdict: "approved" as const }, { commit: "bb" }];

  expect([
    lastOf(reviews, [thread(1, "grace", "ada")]),
    lastOf(reviews, [thread(0, "ada", "grace")]),
    lastOf([{ commit: "bb" }], [thread(0, "grace", "ada")]),
  ]).toStrictEqual(["aa", "aa", undefined]);
});

test("a review that starts a thread is one, though it says nothing else", () => {
  const started = [{ commit: "aa", verdict: "approved" as const }, { commit: "bb" }, {}];

  expect([
    lastOf([{ commit: "aa" }], [thread(0, "ada")]),
    lastOf(started, [thread(1, "ada")]),
    lastOf(started, [thread(0, "ada"), thread(1, "ada", "grace")]),
    // Submitted as it was written, as a comment made on its own is.
    lastOf([{ commit: "aa", submitted: 61 }, { commit: "bb" }], [thread(1, "ada")]),
  ]).toStrictEqual(["aa", "bb", "bb", "aa"]);
});

test("a review that says nothing isn't one for a thread the viewer starts after it", () => {
  expect(
    lastOf([{ commit: "aa" }, { commit: null, body: "See below" }], [thread(1, "ada")]),
  ).toBeUndefined();
});

test("the viewer's last review is the one before those whose commits GitHub no longer has", () => {
  expect([
    lastOf([
      { commit: "aa", body: "Fine" },
      { commit: null, verdict: "approved" },
    ]),
    lastOf([{ commit: null, verdict: "approved" }]),
  ]).toStrictEqual(["aa", undefined]);
});
