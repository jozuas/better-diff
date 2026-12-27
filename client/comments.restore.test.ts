import * as fc from "fast-check";
import { expect, test } from "vitest";
import { z } from "zod";

import { changedBy, noReview } from "../shared/review";
import { addressee } from "../test/aside";
import { commentBody, keptComment, reviewComments } from "../test/comments";
import { withoutId } from "../test/saved";
import { messageTyped, restored } from "./comments";
import type { ReviewComment } from "./comments";

// What a comment says of which lines, whatever its id.
function said(comment: ReviewComment): string {
  return JSON.stringify(withoutId(comment));
}

test("a review restored has its comments pending again, after those pending, in the order they were sent, each with an id greater than those before it, but for those that say what one pending says on the same lines", () => {
  fc.assert(
    fc.property(reviewComments, reviewComments, (pending, sent) => {
      const { comments } = changedBy({ ...noReview, comments: pending }, [
        restored(pending, { comments: sent, message: "", messageTo: undefined }),
      ]);

      const ids = comments.map(({ id }) => id);
      const pendingSay = new Set(pending.map(said));

      expect(comments.slice(0, pending.length)).toStrictEqual(pending);
      expect(comments.slice(pending.length).map(withoutId)).toStrictEqual(
        sent.filter((comment) => !pendingSay.has(said(comment))).map(withoutId),
      );
      expect(ids).toStrictEqual(ids.toSorted((id, other) => id - other));
      expect(new Set(ids).size).toBe(comments.length);
      expect(z.array(keptComment).safeParse(comments).success).toBe(true);
    }),
  );
});

// A message that says nothing: whitespace, `\r` among it.
const blank = fc.string({ unit: fc.constantFrom(" ", "\n", "\r", "\t"), maxLength: 4 });

const saying = commentBody.filter((message) => message.trim() !== "");

test("a review restored has the message it was sent with again, for whom it was, while the review's message says nothing", () => {
  fc.assert(
    fc.property(blank, saying, addressee, (message, sent, messageTo) => {
      expect(
        changedBy({ ...noReview, message }, [
          restored([], { comments: [], message: sent, messageTo }),
        ]),
      ).toStrictEqual({ ...noReview, message: sent, messageTo });
    }),
  );
});

test("a review restored that wasn't known to be for anyone isn't once it is", () => {
  expect(
    changedBy(noReview, [restored([], { comments: [], message: "Please.", messageTo: undefined })]),
  ).toStrictEqual({ ...noReview, message: "Please." });
});

test("a review restored keeps the review's message, for whom it is, while it says something", () => {
  fc.assert(
    fc.property(saying, commentBody, (message, sent) => {
      const now = { ...noReview, message, messageTo: 12 };

      expect(
        changedBy(now, [restored([], { comments: [], message: sent, messageTo: "agent" })]),
      ).toStrictEqual(now);
    }),
  );
});

test("the message typed says what it was typed over, and whom it's for, once that's known", () => {
  const { messageTo: unknown } = { messageTo: undefined };

  expect([messageTyped("H", "Hm", 12), messageTyped("", "Hm", unknown)]).toStrictEqual([
    { kind: "message", text: "Hm", said: "H", messageTo: 12 },
    { kind: "message", text: "Hm", said: "" },
  ]);
});
