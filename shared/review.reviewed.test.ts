import * as fc from "fast-check";
import { expect, test } from "vitest";

import { reviewChange, reviewComments } from "../test/comments";
import { markedAs, reviewBefore } from "../test/review-before";
import { branch, reviewedWorktree } from "../test/review-parts";
import { changedBy, noReview } from "./review";
import type { Review, ReviewComment } from "./review";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

// The worktrees reviewed that the review keeps.
function reviewedBy({
  reviewed,
  reviewedOn,
}: Review): (Review["reviewed"] | Review["reviewedOn"])[] {
  return [reviewed, reviewedOn];
}

// Changes that send no comments, nor keep by a branch what's kept without one.
const unsending = reviewChange.filter(({ kind }) => kind !== "sent" && kind !== "branch");

test("the worktrees reviewed stay those the last reviews were sent of, whatever else changes", () => {
  fc.assert(
    fc.property(reviewBefore, fc.array(unsending, { maxLength: 6 }), (before, changes) => {
      expect(reviewedBy(changedBy(before, changes))).toStrictEqual(reviewedBy(before));
    }),
  );
});

test("once comments are sent from a branch, the worktree reviewed there is the one they were sent of, in place of any before", () => {
  fc.assert(
    fc.property(
      reviewBefore,
      reviewComments,
      reviewedWorktree,
      branch,
      (before, comments, reviewed, on) => {
        const now = changedBy(before, [{ kind: "sent", comments, reviewed, branch: on }]);

        expect(now.reviewed).toBeUndefined();
        expect(now.reviewedOn).toStrictEqual({ ...before.reviewedOn, [on]: reviewed });
      },
    ),
  );
});

test("comments sent while no branch is checked out, or from before what's reviewed was kept by branch, leave those of the branches as they were", () => {
  fc.assert(
    fc.property(reviewBefore, reviewComments, reviewedWorktree, (before, comments, reviewed) => {
      expect(reviewedBy(changedBy(before, [{ kind: "sent", comments, reviewed }]))).toStrictEqual([
        reviewed,
        before.reviewedOn,
      ]);
    }),
  );
});

test("a review sent without the worktree it was of leaves its branch without one", () => {
  const on = "refs/heads/fix-login";
  const reviewed = { tree: "7777aaaa", sent: 1 };
  const review = { ...noReview, comments: [comment], reviewed, reviewedOn: { [on]: reviewed } };

  expect(changedBy(review, [{ kind: "sent", comments: [comment], branch: on }])).toStrictEqual(
    noReview,
  );
});

test("the worktree reviewed that's kept without a branch is the one checked out's, once that keeps it, but where the one it has was reviewed later", () => {
  const on = "refs/heads/fix-login";
  const first = { tree: "7777aaaa", sent: 1 };
  const second = { tree: "8888bbbb", sent: 2 };
  const keeps = [{ kind: "branch", branch: on } as const];

  expect([
    changedBy({ ...noReview, reviewed: first }, keeps),
    changedBy({ ...noReview, reviewed: second, reviewedOn: { [on]: first } }, keeps),
    changedBy({ ...noReview, reviewed: first, reviewedOn: { [on]: second } }, keeps),
    changedBy(noReview, keeps),
  ]).toStrictEqual([
    { ...noReview, reviewedOn: { [on]: first } },
    { ...noReview, reviewedOn: { [on]: second } },
    { ...noReview, reviewedOn: { [on]: second } },
    noReview,
  ]);
});

test("files marked stay so once a review is sent, but not as marked since the worktree it was sent of, where that's the same as one before", () => {
  fc.assert(
    fc.property(reviewBefore, reviewComments, reviewedWorktree, (before, comments, reviewed) => {
      const { marks } = changedBy(before, [{ kind: "sent", comments, reviewed }]);
      const others = before.marks.filter(({ kept }) => kept !== reviewed.tree);

      expect(marks.map(markedAs)).toStrictEqual(before.marks.map(markedAs));
      expect(marks.filter(({ kept }) => kept === reviewed.tree)).toStrictEqual([]);
      expect(marks).toStrictEqual(expect.arrayContaining(others));
    }),
  );
});

test("a review sent without the worktree it was of leaves files as they were marked", () => {
  fc.assert(
    fc.property(reviewBefore, reviewComments, (before, comments) => {
      expect(changedBy(before, [{ kind: "sent", comments }]).marks).toStrictEqual(before.marks);
    }),
  );
});
