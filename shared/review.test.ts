import * as fc from "fast-check";
import { expect, test } from "vitest";

import { asideMessage } from "../test/aside";
import { addressee, commentBody, mark, reviewChange, reviewComments } from "../test/comments";
import { lineText } from "../test/line-texts";
import { reviewedWorktree } from "../test/review-parts";
import {
  changedBy,
  noReview,
  review as reviewSchema,
  reviewChange as reviewChangeSchema,
} from "./review";
import type { Addressee, Mark, Review, ReviewChange, ReviewComment } from "./review";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

// Comments, and an id none of them has, which is often less than some of theirs.
const withFreeId = fc
  .tuple(reviewComments, fc.integer({ min: 1, max: 20 }))
  .filter(([comments, id]) => comments.every((each) => each.id !== id));

test("a comment made is pending among the others in the order of their ids", () => {
  fc.assert(
    fc.property(withFreeId, ([comments, id]) => {
      const made = { ...comment, id, body: "And?" };
      const after = changedBy({ ...noReview, comments }, [{ kind: "add", comment: made }]);

      expect(after.comments).toStrictEqual(
        [...comments, made].toSorted((one, other) => one.id - other.id),
      );
    }),
  );
});

test("a review restored has its comments among those pending in the order of their ids, but for one with the id of one pending", () => {
  const pending = { ...comment, id: 5 };
  const earlier = { ...comment, id: 3, body: "Earlier." };
  const taken = { ...comment, id: 5, body: "Taken." };

  expect(
    changedBy({ ...noReview, comments: [pending] }, [
      { kind: "restore", comments: [taken, earlier], message: "" },
    ]).comments,
  ).toStrictEqual([earlier, pending]);
});

test("each change is one the plugin's server reads as it is", () => {
  fc.assert(
    fc.property(reviewChange, (change) => {
      expect(reviewChangeSchema.parse(change)).toStrictEqual(change);
    }),
  );
});

// What tells a comment's line apart, as it was started, or with more of the lines around it once its
// version's been read.
const anchor = fc.record(
  {
    text: lineText,
    before: fc.array(lineText, { maxLength: 3 }),
    after: fc.array(lineText, { maxLength: 3 }),
    nearby: fc.record({ before: lineText, after: lineText }, { noNullPrototype: true }),
  },
  { requiredKeys: ["text", "before", "after"], noNullPrototype: true },
);

test("what tells each of a comment's lines apart is read as it was kept", () => {
  fc.assert(
    fc.property(anchor, anchor, (last, first) => {
      const kept = { ...comment, anchor: last, start: { side: "old", line: 1, anchor: first } };

      expect(reviewSchema.parse({ ...noReview, comments: [kept] }).comments).toStrictEqual([kept]);
    }),
  );
});

// Comments, and one of them.
const oneOfSome = reviewComments
  .filter((comments) => comments.length > 0)
  .chain((comments) => fc.constantFrom(...comments).map((each) => ({ comments, each })));

test("a comment made with the id of one pending changes nothing", () => {
  fc.assert(
    fc.property(oneOfSome, commentBody, ({ comments, each }, body) => {
      const review = { ...noReview, comments };

      expect(
        changedBy(review, [{ kind: "add", comment: { ...comment, id: each.id, body } }]),
      ).toStrictEqual(review);
    }),
  );
});

test("a comment deleted is no longer pending, and the others stay as they were", () => {
  fc.assert(
    fc.property(reviewComments, fc.integer({ min: 1, max: 20 }), (comments, id) => {
      expect(
        changedBy({ ...noReview, comments, message: "Fix." }, [{ kind: "delete", id }]),
      ).toStrictEqual({
        ...noReview,
        comments: comments.filter((each) => each.id !== id),
        message: "Fix.",
      });
    }),
  );
});

test("the message typed takes the place of the review's, and so does one changed from what it said, while it still says it", () => {
  fc.assert(
    fc.property(commentBody, commentBody, (message, text) => {
      const review = { ...noReview, comments: [comment], message };
      const typed = { ...noReview, comments: [comment], message: text };

      expect(changedBy(review, [{ kind: "message", text }])).toStrictEqual(typed);
      expect(changedBy(review, [{ kind: "message", text, said: message }])).toStrictEqual(typed);
    }),
  );
});

test("a message changed from what it said changes nothing once it says something else", () => {
  fc.assert(
    fc.property(
      fc.tuple(commentBody, commentBody).filter(([message, said]) => message !== said),
      commentBody,
      ([message, said], text) => {
        const review = { ...noReview, comments: [comment], message };

        expect(changedBy(review, [{ kind: "message", text, said }])).toStrictEqual(review);
      },
    ),
  );
});

// Whom the message is for, once it's typed over one that's for whom that is.
function forWhom(
  before: Pick<Review, "message" | "messageTo">,
  typed: Omit<Extract<ReviewChange, { kind: "message" }>, "kind">,
): Addressee | undefined {
  return changedBy({ ...noReview, ...before }, [{ kind: "message", ...typed }]).messageTo;
}

test("the message is for whom it was started for while it says something, and once it says nothing, for no one", () => {
  const started = { message: "Hm", messageTo: 12 };

  expect([
    forWhom({ message: "" }, { text: "Hm", messageTo: 12 }),
    forWhom(started, { text: "Hmm" }),
    forWhom(started, { text: "Hmm", messageTo: "agent" }),
    forWhom(started, { text: " \n", messageTo: 12 }),
    forWhom({ message: " ", messageTo: 12 }, { text: "Hm" }),
    forWhom({ message: "Hm" }, { text: "Hmm" }),
  ]).toStrictEqual([12, 12, "agent", undefined, undefined, undefined]);
  expect(changedBy({ ...noReview, ...started }, [{ kind: "message", text: "" }])).toStrictEqual(
    noReview,
  );
});

test("a message is for whom it was, whatever else changes", () => {
  const others = reviewChange.filter(
    ({ kind }) => !["message", "setAside", "forget"].includes(kind),
  );

  const started = { ...noReview, message: "Hm", messageTo: 12 };

  fc.assert(
    fc.property(fc.array(others, { maxLength: 6 }), (changes) => {
      expect(changedBy(started, changes)).toMatchObject({ message: "Hm", messageTo: 12 });
    }),
  );
});

test("an edit of a comment none pending has, or that says something else, changes nothing", () => {
  const review = { ...noReview, comments: [comment] };

  expect(changedBy(review, [{ kind: "edit", id: 3, body: "And?" }])).toStrictEqual(review);
  expect(changedBy(review, [{ kind: "edit", id: 2, body: "And?", said: "How?" }])).toStrictEqual(
    review,
  );
  expect(changedBy(review, [{ kind: "edit", id: 2, body: "And?", said: "Why?" }])).toStrictEqual({
    ...noReview,
    comments: [{ ...comment, body: "And?" }],
  });
});

test("a comment edited is unfinished only where the edit is, whatever it was, and stays on its lines", () => {
  fc.assert(
    fc.property(oneOfSome, commentBody, ({ comments, each }, body) => {
      const review = { ...noReview, comments };
      const edit: ReviewChange = { kind: "edit", id: each.id, body, said: each.body };
      const { unfinished: _unfinished, ...finished } = { ...each, body };

      expect(changedBy(review, [edit]).comments).toContainEqual(finished);
      expect(changedBy(review, [{ ...edit, unfinished: true }]).comments).toContainEqual({
        ...finished,
        unfinished: true,
      });
    }),
  );
});

test("changes are made one after another, each on what those before it made", () => {
  fc.assert(
    fc.property(fc.array(reviewChange, { maxLength: 6 }), fc.nat(6), (changes, at) => {
      const first = changes.slice(0, at);

      expect(changedBy(changedBy(noReview, first), changes.slice(at))).toStrictEqual(
        changedBy(noReview, changes),
      );
    }),
  );
  expect(
    changedBy(noReview, [
      { kind: "add", comment },
      { kind: "delete", id: 2 },
    ]),
  ).toStrictEqual(noReview);
  expect(
    changedBy(noReview, [
      { kind: "delete", id: 2 },
      { kind: "add", comment },
    ]),
  ).toStrictEqual({ ...noReview, comments: [comment] });
});

// A review with comments, of a worktree reviewed before, if any was.
const reviewBefore: fc.Arbitrary<Review> = fc.record(
  {
    comments: reviewComments,
    message: commentBody,
    messageTo: addressee,
    reviewed: reviewedWorktree,
    marks: fc.array(mark, { maxLength: 6 }),
    aside: fc.array(asideMessage, { maxLength: 3 }),
  },
  { requiredKeys: ["comments", "message", "marks"], noNullPrototype: true },
);

test("making a change leaves the review it's made on as it was", () => {
  fc.assert(
    fc.property(reviewBefore, reviewChange, (review, change) => {
      const before = structuredClone(review);

      changedBy(review, [change]);

      expect(review).toStrictEqual(before);
    }),
  );
});

// Changes that send no comments.
const unsending = reviewChange.filter(({ kind }) => kind !== "sent");

test("the worktree reviewed stays the one the last review was sent of, whatever else changes", () => {
  fc.assert(
    fc.property(reviewBefore, fc.array(unsending, { maxLength: 6 }), (before, changes) => {
      expect(changedBy(before, changes).reviewed).toStrictEqual(before.reviewed);
    }),
  );
});

test("once comments are sent, the worktree reviewed is the one they were sent of, in place of any before", () => {
  fc.assert(
    fc.property(reviewBefore, reviewComments, reviewedWorktree, (before, comments, reviewed) => {
      expect(changedBy(before, [{ kind: "sent", comments, reviewed }]).reviewed).toStrictEqual(
        reviewed,
      );
    }),
  );
});

test("a review sent without the worktree it was of leaves the review without one", () => {
  const review = { ...noReview, comments: [comment], reviewed: { tree: "7777aaaa", sent: 1 } };

  expect(changedBy(review, [{ kind: "sent", comments: [comment] }])).toStrictEqual(noReview);
});

test("a review sent while what's changed since is still told from the one before only has its comments pend no more", () => {
  fc.assert(
    fc.property(reviewBefore, (before) => {
      const sent = before.comments.slice(1);

      expect(
        changedBy(before, [{ kind: "sent", comments: sent, reviewed: "still" }]),
      ).toStrictEqual({ ...before, comments: before.comments.slice(0, 1) });
    }),
  );
});

// What tells a file marked as one version from the same file marked as another.
function markedAs({ path, version }: Mark): string {
  return JSON.stringify([path, version]);
}

test("files marked are marked after those marked before, each once as each version, with what they were marked with last", () => {
  fc.assert(
    fc.property(
      reviewBefore,
      fc.uniqueArray(mark, { selector: markedAs, maxLength: 3 }),
      (before, made) => {
        const { marks, ...others } = changedBy(before, [{ kind: "mark", marks: made }]);
        const { marks: earlier, ...unchanged } = before;

        expect(others).toStrictEqual(unchanged);
        expect(marks.slice(marks.length - made.length)).toStrictEqual(made);
        expect(marks.slice(0, marks.length - made.length)).toStrictEqual(
          earlier.filter((each) => made.every((other) => markedAs(other) !== markedAs(each))),
        );
      },
    ),
  );
});

test("files unmarked aren't marked as any version, and the others stay as they were", () => {
  fc.assert(
    fc.property(reviewBefore, fc.array(mark, { maxLength: 2 }), (before, some) => {
      const paths = some.map(({ path }) => path);
      const { marks, ...others } = changedBy(before, [{ kind: "unmark", paths }]);
      const { marks: earlier, ...unchanged } = before;

      expect(others).toStrictEqual(unchanged);
      expect(marks).toStrictEqual(earlier.filter(({ path }) => !paths.includes(path)));
    }),
  );
});

test("a workspace keeps the 500 files marked last", () => {
  const made = Array.from({ length: 501 }, (_, at) => ({ path: String(at), version: "none" }));

  expect(changedBy(noReview, [{ kind: "mark", marks: made }]).marks).toStrictEqual(made.slice(1));
});

test("files marked stay so once a review is sent, but not as marked since the one before it", () => {
  fc.assert(
    fc.property(reviewBefore, reviewComments, reviewedWorktree, (before, comments, reviewed) => {
      expect(changedBy(before, [{ kind: "sent", comments, reviewed }]).marks).toStrictEqual(
        before.marks.map(({ path, version }) => ({ path, version })),
      );
    }),
  );
});

test("a review kept before files could be marked has none marked", () => {
  expect(reviewSchema.parse({ comments: [comment], message: "Fix." })).toStrictEqual({
    comments: [comment],
    message: "Fix.",
    marks: [],
  });
});
