import { expect, test } from "vitest";

import { noReview } from "../shared/review";
import type { Review, ReviewChange, ReviewComment } from "../shared/review";
import { added, comment, typed } from "../test/answered-view";
import { replyOf } from "../test/replies";
import { lateNote, lateRepliesSaid, lateSaid } from "./late";

const since: Review = { ...noReview, message: "Three things." };
const late: Review = { ...since, late: [{ text: "Thanks." }] };

const none: ReadonlySet<number> = new Set();

const said = [
  {
    said: "Your message is kept under the review's: another was written meanwhile.",
    options: { variant: "warning", durationMs: 4275 },
  },
];

test("a view told that the message typed there came late says that it's kept, and why", () => {
  const changes = [added, typed("Thanks.")];

  expect(
    lateSaid({ before: { ...noReview, message: "Thanks." }, now: late, changes }, none),
  ).toStrictEqual(said);
  expect(
    lateSaid({ before: { ...since, late: [{ text: "Hm" }] }, now: late, changes }, none),
  ).toStrictEqual(said);
});

test("a view told that a message typed there came late says so where it knew of another that had, and not of one that's gone", () => {
  const before = { ...since, late: [{ text: "Hm" }] };
  const now = { ...since, late: [{ text: "Hm" }, { text: "Thanks." }] };

  expect(lateSaid({ before, now, changes: [typed("Thanks.")] }, none)).toStrictEqual(said);
  expect(lateSaid({ before: now, now: before, changes: [typed("Thanks.")] }, none)).toStrictEqual(
    [],
  );
});

test("a view says nothing of a message that came late from another client, one it knew of, or one that's the review's", () => {
  expect([
    lateSaid({ before: since, now: late, changes: [] }, none),
    lateSaid({ before: since, now: late, changes: [added, typed("Hm")] }, none),
    lateSaid({ before: late, now: late, changes: [typed("Thanks.")] }, none),
    lateSaid({ before: noReview, now: since, changes: [typed(since.message)] }, none),
  ]).toStrictEqual([[], [], [], []]);
});

const line = { path: "a.txt", side: "new", line: 3 } as const;

// An edit of the comment with the id, kept with the other once it's late, and that.
function editOf(id: number, kept: number): ReviewChange {
  return { kind: "edit", id, body: "So?", said: "Why?", instead: { ...line, id: kept } };
}

function keptAs(id: number): ReviewComment {
  return { ...line, id, body: "So?", unfinished: true, lateOf: 2 };
}

// What's said as the comments are heard of, once those with the IDs are posted, of the edits.
function saidOf(
  comments: ReviewComment[],
  posted: readonly number[] = [],
  changes: ReviewChange[] = [added, editOf(2, 7), typed("Hm")],
): string[] {
  const now = { ...noReview, comments };
  const before = { ...noReview, comments: [{ ...comment, body: "So?" }] };

  return lateSaid({ before, now, changes }, new Set(posted)).map((each) => each.said);
}

test("a view told that an edit made there came late says that it's kept, and what had become of the comment", () => {
  expect(saidOf([keptAs(7)], [2])).toStrictEqual([
    "Your edit is kept, unfinished: the comment was posted meanwhile.",
  ]);
  expect(saidOf([keptAs(7)], [7])).toStrictEqual([
    "Your edit is kept, unfinished: the comment was sent or deleted meanwhile.",
  ]);
  expect(saidOf([{ ...comment, body: "How?" }, keptAs(7)], [2])).toStrictEqual([
    "Your edit is kept, unfinished: the comment was edited meanwhile.",
  ]);
});

test("a view says nothing of an edit that isn't late, that it knew was, or that has nowhere to be kept", () => {
  const { instead: _instead, ...nowhere } = { ...editOf(2, 7), instead: undefined };
  const now = { ...noReview, comments: [keptAs(7)] };

  expect([
    saidOf([{ ...comment, body: "So?" }]),
    saidOf([keptAs(7)], [], [nowhere]),
    lateSaid({ before: now, now, changes: [editOf(2, 7)] }, none),
  ]).toStrictEqual([[], [], []]);
});

test("a view says once, in one toast, whatever it's to of all that came late", () => {
  const now = { ...late, comments: [keptAs(7), keptAs(8)] };
  const changes = [editOf(2, 7), editOf(3, 8), typed("Thanks.")];

  expect(lateSaid({ before: since, now, changes }, new Set([2, 3]))).toStrictEqual([
    {
      said: "Your message is kept under the review's: another was written meanwhile. Your edit is kept, unfinished: the comment was posted meanwhile.",
      options: { variant: "warning", durationMs: 5900 },
    },
  ]);
});

test("a view says the same of a late edit of a reply", () => {
  const change = {
    kind: "edit",
    id: 2,
    body: "So?",
    said: "Done.",
    instead: { id: 7, pullRequest: "", thread: "t1" },
  } as const;

  const now = [replyOf({ id: 7, body: "So?", unfinished: true, lateOf: 2 })];
  const heard = { before: [replyOf({ id: 2, body: "So?" })], now, changes: [change] };

  expect(lateRepliesSaid(heard, new Set([2]))).toStrictEqual([
    {
      said: "Your edit is kept, unfinished: the reply was posted meanwhile.",
      options: { variant: "warning", durationMs: 4050 },
    },
  ]);
  expect(lateRepliesSaid(heard, none).map((each) => each.said)).toStrictEqual([
    "Your edit is kept, unfinished: the reply was deleted meanwhile.",
  ]);
});

test("a review goes without what came late, which is said where there's any", () => {
  expect(lateNote(true)).toStrictEqual(["What's also written in another window isn't part of it"]);
  expect(lateNote(false)).toStrictEqual([]);
});
