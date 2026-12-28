import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commentBody, reviewComments } from "../test/comments";
import { replyOf } from "../test/replies";
import { repliesChangedBy } from "./kept-replies";
import type { Reply, ReplyChange } from "./replies";
import { changedBy, forPull, noReview } from "./review";
import type { ReviewChange, ReviewComment } from "./review";

const line = { path: "a.txt", side: "new", line: 3 } as const;
const comment: ReviewComment = { ...line, id: 2, body: "Why?" };

// The edit of the comment to say the one, made while it said the other, with where it's kept if it's late.
function edit(body: string, said = "Why?", id = 7): ReviewChange {
  return { kind: "edit", id: 2, body, said, instead: { ...line, id } };
}

const kept: ReviewComment = { ...line, id: 7, body: "Why not?", unfinished: true, lateOf: 2 };

function after(comments: readonly ReviewComment[], ...changes: ReviewChange[]): ReviewComment[] {
  return changedBy({ ...noReview, comments: [...comments] }, changes).comments;
}

test("an edit that comes late, of a comment that no longer pends, or says something else by then, is kept unfinished on its line, beside those pending, as they were, for the pull request that the comment was for, if it still pends", () => {
  fc.assert(
    fc.property(
      reviewComments,
      fc.integer({ min: 21, max: 30 }),
      commentBody,
      (comments, id, since) => {
        const change = edit("Why not?", `Why?${since}`, id);
        const its = comments.find((each) => each.id === 2)?.pullRequest;
        const late = forPull({ ...kept, id }, its);

        expect(after(comments, change)).toStrictEqual([...comments, late]);
      },
    ),
  );
});

test("an edit that comes late is kept for the pull request that the view had the comment for, whichever it's been moved to since, or wherever it no longer pends", () => {
  const [on12, on13] = [12, 13].map((number) => `https://github.com/octo/sample/pull/${number}`);
  const since = { ...comment, body: "How?", pullRequest: String(on13) };
  const instead = { ...line, id: 7, pullRequest: String(on12) };
  const change: ReviewChange = { kind: "edit", id: 2, body: "Why not?", said: "Why?", instead };
  const late = { ...kept, pullRequest: on12 };

  expect(after([since], change)).toStrictEqual([since, late]);
  expect(after([], change)).toStrictEqual([late]);
  expect(after([{ ...since, body: "Why?" }], change)).toStrictEqual([
    { ...since, body: "Why not?" },
  ]);
});

test("an edit that isn't late changes the comment alone, and one that comes late with nothing of its own, or that knows of nowhere to be kept, nothing", () => {
  const since = { ...comment, body: "How?" };
  const { instead: _instead, ...nowhere } = { ...edit("Why not?"), instead: undefined };

  expect(after([comment], edit("Why not?"))).toStrictEqual([{ ...comment, body: "Why not?" }]);
  expect(after([since], edit("How?"))).toStrictEqual([since]);
  expect(after([since], edit("Why?"))).toStrictEqual([since]);
  expect(after([], edit("Why?"))).toStrictEqual([]);
  expect(after([since], nowhere)).toStrictEqual([since]);
});

test("an edit that comes late is kept though another comment says the same, or one says so that it isn't of", () => {
  const other = { ...comment, id: 3, body: "Why not?" };

  expect(after([other], edit("Why not?"))).toStrictEqual([other, kept]);
});

test("what's edited on a view that hasn't heard that an edit of its came late goes on in what that was kept as, which stays unfinished, and a deletion there deletes it, and not the comment", () => {
  const since = { ...comment, body: "How?" };
  const again = { ...kept, body: "Why not so?" };

  expect(after([since], edit("Why not?"), edit("Why not so?", "Why not?", 9))).toStrictEqual([
    since,
    again,
  ]);
  expect(after([since, again], { kind: "delete", id: 2, said: again.body })).toStrictEqual([since]);
  expect(after([since, kept], edit("So?", "How?", 9))).toStrictEqual([
    { ...comment, body: "So?" },
    kept,
  ]);
});

test("what a late edit was kept as is a comment of its own once it's edited itself, or that is set aside", () => {
  const { unfinished: _unfinished, lateOf: _lateOf, ...finished } = kept;
  const change = { kind: "edit", id: 7, body: "So?", said: "Why not?" } as const;

  expect(after([kept], change)).toStrictEqual([{ ...finished, body: "So?" }]);
  expect(after([kept], { ...change, unfinished: true })).toStrictEqual([
    { ...finished, body: "So?", unfinished: true },
  ]);
});

test("a comment's deleted while it says what it did as that was asked, or by a view that doesn't say what that was, whatever it says", () => {
  expect(after([comment], { kind: "delete", id: 2, said: "Why?" })).toStrictEqual([]);
  expect(after([comment], { kind: "delete", id: 2, said: "How?" })).toStrictEqual([comment]);
  expect(after([comment, kept], { kind: "delete", id: 2 })).toStrictEqual([kept]);
});

test("what a late edit was kept as no longer pends once the comment's sent as the view that made it shows it, and else does", () => {
  const since = { ...comment, body: "How?" };
  const other = { ...kept, id: 8, lateOf: 3 };
  const sent = { ...comment, body: "Why not?" };

  expect(after([since, kept, other], { kind: "sent", comments: [sent] })).toStrictEqual([
    since,
    other,
  ]);
  expect(after([since, kept], { kind: "sent", comments: [since] })).toStrictEqual([kept]);
});

const reply = replyOf({ id: 2 });
const to = { id: 7, pullRequest: reply.pullRequest, thread: reply.thread };

function replyEdit(body: string, said = "Done.", id = 7): Extract<ReplyChange, { kind: "edit" }> {
  return { kind: "edit", id: 2, body, said, instead: { ...to, id } };
}

const keptReply: Reply = { ...to, body: "Done now.", unfinished: true, lateOf: 2 };

test("an edit of a reply that comes late is kept unfinished in its thread, resolving that as the edit did, and answering nothing until it's finished", () => {
  const change = replyEdit("Done now.");
  const since = { ...reply, body: "Done, I think." };
  const answers = { last: "c1", at: 5 };

  expect(repliesChangedBy([reply], [change])).toStrictEqual([{ ...reply, body: "Done now." }]);
  expect(repliesChangedBy([since], [change])).toStrictEqual([since, keptReply]);
  expect(repliesChangedBy([], [{ ...change, answers, resolves: ["c1"] }])).toStrictEqual([
    { ...keptReply, resolves: ["c1"] },
  ]);
  expect(repliesChangedBy([since], [replyEdit("Done.")])).toStrictEqual([since]);
});

test("what's edited of a reply on a view that hasn't heard that an edit of its came late goes on in what that was kept as, and a deletion there deletes it", () => {
  const answers = { last: "c1", at: 5 };
  const again = { ...replyEdit("Done at last.", "Done now.", 9), answers };
  const resolving = { ...keptReply, resolves: ["c1"] };

  expect(repliesChangedBy([resolving], [again])).toStrictEqual([
    { ...keptReply, body: "Done at last." },
  ]);
  expect(repliesChangedBy([keptReply], [{ ...again, resolves: ["c2"] }])).toStrictEqual([
    { ...keptReply, body: "Done at last.", resolves: ["c2"] },
  ]);
  expect(
    repliesChangedBy([reply, keptReply], [{ kind: "delete", id: 2, said: "Done now." }]),
  ).toStrictEqual([reply]);
  expect(
    repliesChangedBy([keptReply], [{ kind: "edit", id: 7, body: "So?", said: "Done now." }]),
  ).toStrictEqual([{ ...to, body: "So?" }]);
});
