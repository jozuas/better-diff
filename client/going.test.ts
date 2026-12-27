import { expect, test, vi } from "vitest";

import type { ReviewComment } from "./comments";
import { commentGoing, reviewGoing, sendsAlone, sentOf } from "./going";

const comment: ReviewComment = { id: 1, path: "a.txt", side: "new", line: 1, body: "Why?" };
const other: ReviewComment = { ...comment, id: 3, line: 4 };
const unfinished: ReviewComment = { ...comment, id: 2, unfinished: true };

test("a review goes with its message, but for the comments that aren't finished, and those of it sent are restored with that, for whom it was", () => {
  const written = { message: "Fix these.", messageTo: 12 };
  const going = reviewGoing({ comments: [comment, unfinished, other], ...written });

  expect(going).toMatchObject({ comments: [comment, other], asks: "Fix these.", ...written });
  expect(sentOf(going, "Reviewer", [other])).toStrictEqual({
    what: "review",
    to: "Reviewer",
    comments: [other],
    ...written,
  });
});

test("a comment that goes by itself goes with the note to the agent, and is restored without that, or any message", () => {
  const going = commentGoing(comment, "Is this so?");

  expect(going).toMatchObject({ comments: [comment], asks: "Is this so?" });
  expect(going.message).toBeUndefined();
  expect(sentOf(going, "a new agent", [comment])).toStrictEqual({
    what: "comment",
    to: "a new agent",
    comments: [comment],
    message: "",
    messageTo: undefined,
  });
});

test("a comment can be sent by itself, but for one that isn't finished", () => {
  const ask = vi.fn<(id: number) => void>();

  sendsAlone(other, ask)?.();

  expect(ask.mock.calls).toStrictEqual([[3]]);
  expect(sendsAlone(unfinished, ask)).toBeUndefined();
});
