import * as fc from "fast-check";
import { expect, test } from "vitest";

import { reviewComments } from "../test/comments";
import { commentPull } from "../test/review-parts";
import { changedBy, noReview, saidOf } from "./review";
import type { ReviewChange, ReviewComment } from "./review";

function after(comments: readonly ReviewComment[], ...changes: ReviewChange[]): ReviewComment[] {
  return changedBy({ ...noReview, comments: [...comments] }, changes).comments;
}

// Comments, and which of them is moved.
const oneMoved = reviewComments
  .filter((comments) => comments.length > 0)
  .chain((comments) =>
    fc.record({ comments: fc.constant(comments), at: fc.nat(comments.length - 1) }),
  );

test("a comment moved to a pull request is for that one, whichever it was for, and nothing else changes", () => {
  fc.assert(
    fc.property(oneMoved, commentPull, ({ comments, at }, pullRequest) => {
      const moves = comments
        .slice(at, at + 1)
        .map(({ id }): ReviewChange => ({ kind: "move", id, pullRequest }));

      const moved = after(comments, ...moves);

      expect(moved.map(saidOf)).toStrictEqual(comments.map(saidOf));
      expect(moved.map((each) => each.pullRequest)).toStrictEqual(
        comments.map((each) => each.pullRequest).with(at, pullRequest),
      );
      expect(after(comments, { kind: "move", id: 21, pullRequest })).toStrictEqual(comments);
    }),
  );
});

test("a comment that's sent no longer pends, though it's been moved to another pull request since, or what sent it doesn't say which it's for", () => {
  fc.assert(
    fc.property(reviewComments, commentPull, (comments, pullRequest) => {
      const moves = comments.map(({ id }): ReviewChange => ({ kind: "move", id, pullRequest }));

      expect(after(comments, ...moves, { kind: "sent", comments })).toStrictEqual([]);
      expect(after(comments, { kind: "sent", comments: comments.map(saidOf) })).toStrictEqual([]);
    }),
  );
});

test("a comment that's restored is there again, though another says the same on its line for another pull request", () => {
  const line = { path: "a.txt", side: "new", line: 3, body: "Why?" } as const;
  const [on12, on13] = [12, 13].map((number) => `https://github.com/octo/sample/pull/${number}`);
  const now: ReviewComment = { ...line, id: 1, pullRequest: String(on12) };
  const comment: ReviewComment = { ...line, id: 2, pullRequest: String(on13) };

  expect(
    after([now], { kind: "restore", comments: [comment, { ...now, id: 3 }], message: "" }),
  ).toStrictEqual([now, comment]);
});
