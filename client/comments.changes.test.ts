import * as fc from "fast-check";
import { expect, test } from "vitest";

import { changedBy, noReview, reviewChange } from "../shared/review";
import { commentBody, commentTarget, reviewComments } from "../test/comments";
import { savedIn } from "../test/saved";
import { commentSetAside, discarded, saved } from "./comments";
import type { ReviewComment } from "./comments";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

const id = fc.option(fc.integer({ min: 1, max: 20 }), { nil: undefined });

// A comment being written: a new one, an edit, and an edit with what the comment said as it
// started.
const editing = fc.oneof(
  fc.record({ target: commentTarget, id }, { noNullPrototype: true }),
  fc.record({ target: commentTarget, id, said: commentBody }, { noNullPrototype: true }),
);

test("what saving changes is a change the plugin's server reads as it is, whether or not an edit has what the comment said as it started", () => {
  fc.assert(
    fc.property(reviewComments, editing, commentBody, (comments, written, text) => {
      const change = saved(comments, written, `[${text}]`);

      expect(reviewChange.parse(change)).toStrictEqual(change);
    }),
  );
});

test("what's written of a comment as another's started is kept on its line as saving it would, but unfinished, and nothing is of one that says nothing", () => {
  fc.assert(
    fc.property(reviewComments, commentTarget, commentBody, (comments, target, text) => {
      const review = { ...noReview, comments };
      const written = { target, id: undefined };

      const { comments: after } = changedBy(
        review,
        commentSetAside(comments, written, `[${text}]`),
      );

      expect(after.slice(0, -1)).toStrictEqual(comments);
      expect(after.at(-1)).toMatchObject({ ...target, body: `[${text}]`, unfinished: true });
      expect(commentSetAside(comments, written, " \r\n")).toStrictEqual([]);
    }),
  );
});

test("an edit set aside has the comment say what's written so far, unfinished, until it's saved", () => {
  const edit = { target: comment, id: 2, said: "Why?" };

  const aside = changedBy(
    { ...noReview, comments: [comment] },
    commentSetAside([comment], edit, "Why n"),
  );

  expect(aside.comments).toStrictEqual([{ ...comment, body: "Why n", unfinished: true }]);
  expect(savedIn(aside.comments, { ...edit, said: "Why n" }, "Why not?")).toStrictEqual([
    { ...comment, body: "Why not?" },
  ]);
});

test("discarding the review deletes the comments pending and empties the message, but leaves a comment another client made meanwhile, and a message typed there", () => {
  fc.assert(
    fc.property(reviewComments, commentBody, (comments, message) => {
      const since = { ...comment, id: 99 };

      const kept = { ...noReview, comments: [...comments, since], message };
      const typed = { ...kept, message: `${message}, and more` };

      expect(changedBy(kept, discarded(comments, message))).toStrictEqual({
        ...noReview,
        comments: [since],
      });
      expect(changedBy(typed, discarded(comments, message)).message).toBe(typed.message);
    }),
  );
});
