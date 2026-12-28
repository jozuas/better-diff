import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commentBody, needsBranch, reviewChange, reviewComments } from "../test/comments";
import { mark } from "../test/marks";
import { reviewedWorktree } from "../test/review-parts";
import { review as earlierSchema } from "../test/review-schema-75321cb";
import { changedBy, review as reviewSchema } from "./review";
import type { Review, ReviewChange, ReviewComment } from "./review";
import { finishedOf } from "./unfinished";

// A review a workspace keeps, with comments on lines of the merge base among its comments, but for those
// that aren't finished, which it keeps apart.
const review = fc.record(
  {
    comments: reviewComments.map(finishedOf),
    message: commentBody,
    reviewed: reviewedWorktree,
    marks: fc.array(mark, { maxLength: 3 }),
  },
  { requiredKeys: ["comments", "message", "marks"], noNullPrototype: true },
);

// The comment without which merge base its lines are of, and which pull request it's for.
function withoutNew({
  base: _base,
  pullRequest: _pullRequest,
  start,
  ...comment
}: ReviewComment): ReviewComment {
  if (start === undefined) {
    return comment;
  }

  const { base: _startBase, ...first } = start;

  return { ...comment, start: first };
}

test("an app from before comments could be on lines of the merge base reads a review with some, each as one on the older side", () => {
  fc.assert(
    fc.property(review, (kept) => {
      expect(earlierSchema.parse(kept)).toStrictEqual({
        ...kept,
        comments: kept.comments.map(withoutNew),
      });
    }),
  );
});

test("a review kept before comments could be on lines of the merge base is read as it was", () => {
  fc.assert(
    fc.property(review, (kept) => {
      const earlier = earlierSchema.parse(kept);

      expect(reviewSchema.parse(earlier)).toStrictEqual(earlier);
      expect(reviewSchema.parse(kept)).toStrictEqual(kept);
    }),
  );
});

// The change as an app from before comments could be on lines of the merge base makes it, of
// comments it has without which merge base their lines are of, or which pull request they're for. It finishes each comment it edits, and says
// neither where to keep an edit that comes late nor what one it deletes said.
function asEarlier(change: ReviewChange): ReviewChange {
  if (change.kind === "add") {
    return { ...change, comment: withoutNew(change.comment) };
  }

  if (change.kind === "edit") {
    const { unfinished: _unfinished, instead: _instead, ...edit } = change;

    return edit;
  }

  if (change.kind === "delete") {
    return { kind: "delete", id: change.id };
  }

  return change.kind === "sent" || change.kind === "restore"
    ? { ...change, comments: change.comments.map(withoutNew) }
    : change;
}

// Changes such an app makes of the review as it reads it: any, and often that it has sent all the
// comments it reads, or restored them.
function earlierChanges(kept: Review): fc.Arbitrary<ReviewChange[]> {
  const { comments } = earlierSchema.parse(kept);

  return fc.array(
    fc.oneof(
      { weight: 3, arbitrary: reviewChange.filter(({ kind }) => kind !== "move").map(asEarlier) },
      { weight: 1, arbitrary: fc.constant<ReviewChange>({ kind: "sent", comments }) },
      {
        weight: 1,
        arbitrary: fc.constant<ReviewChange>({ kind: "restore", comments, message: "" }),
      },
    ),
    { maxLength: 6 },
  );
}

// The lines of the comments on lines of the merge base, by the comments' ids.
function onMergeBase({ comments }: Review): Map<number, Omit<ReviewComment, "id" | "body">> {
  return new Map(
    comments.filter(needsBranch).map(({ id, body: _body, ...target }) => [id, target]),
  );
}

function deletedBy(changes: readonly ReviewChange[]): Set<number> {
  return new Set(changes.flatMap((change) => (change.kind === "delete" ? [change.id] : [])));
}

test("what an app from before comments could be on lines of the merge base changes leaves each on its line, for the pull request it was for, unless it deletes it", () => {
  fc.assert(
    fc.property(
      review.chain((kept) => fc.tuple(fc.constant(kept), earlierChanges(kept))),
      ([kept, changes]) => {
        const deleted = deletedBy(changes);
        const left = [...onMergeBase(kept)].filter(([id]) => !deleted.has(id));

        expect(onMergeBase(changedBy(kept, changes))).toStrictEqual(new Map(left));
      },
    ),
  );
});
