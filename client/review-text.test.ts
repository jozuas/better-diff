import { expect, test } from "vitest";

import { replyOf } from "../test/replies";
import {
  barShows,
  discardLabel,
  editorSaid,
  isDiscardable,
  pendingCount,
  pendingSaid,
  reviewLabel,
  reviewTitle,
  sendLabel,
  unresolvedLabel,
  writtenNowhereSaid,
} from "./review-text";

const pendingOne = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" } as const;

test("the buttons say how many comments are pending, and whether they're being sent, or posted", () => {
  expect([reviewLabel(3), reviewTitle(3)]).toStrictEqual(["Review (3)", "REVIEW · 3 PENDING"]);
  expect([reviewLabel(0), reviewTitle(0)]).toStrictEqual(["Review", "REVIEW"]);
  expect(
    [
      { sending: false, isPosting: false },
      { sending: true, isPosting: false },
      { sending: true, isPosting: true },
    ].map(sendLabel),
  ).toStrictEqual(["Send feedback", "Sending feedback", "Posting review"]);
});

test("replies are pending beside the comments, and each are counted by what they're called", () => {
  expect(pendingCount({ comments: [pendingOne], replies: [replyOf(), replyOf({ id: 2 })] })).toBe(
    3,
  );
  expect([pendingSaid(1, 0), pendingSaid(3, 0)]).toStrictEqual(["1 comment", "3 comments"]);
  expect([pendingSaid(0, 1), pendingSaid(0, 2)]).toStrictEqual(["1 reply", "2 replies"]);
  expect(pendingSaid(2, 1)).toBe("2 comments and 1 reply");
  expect(pendingSaid(0, 0)).toBe("");
});

test("the bar says how many of the pull request's threads are unresolved, and nothing once none is", () => {
  expect([0, 1, 4].map(unresolvedLabel)).toStrictEqual([undefined, "1 unresolved", "4 unresolved"]);
});

test("the review can be discarded while comments or replies are pending, or its message says something", () => {
  const nothing = { comments: [], replies: [] };

  expect(isDiscardable(nothing, "")).toBe(false);
  expect(isDiscardable({ ...nothing, comments: [pendingOne] }, "")).toBe(true);
  expect(isDiscardable({ ...nothing, replies: [replyOf()] }, "")).toBe(true);
  expect(isDiscardable(nothing, "Fix")).toBe(true);
});

test("discarding the review asks once it's pressed, and says how much it deletes where replies are pending", () => {
  const comments = [pendingOne];

  expect(discardLabel(false, { comments, replies: [replyOf()] })).toBe("Discard review");
  expect(discardLabel(true, { comments, replies: [] })).toBe("Confirm discard?");
  expect(discardLabel(true, { comments, replies: [replyOf(), replyOf({ id: 2 })] })).toBe(
    "Confirm: discard 1 comment and 2 replies?",
  );
  expect(discardLabel(true, { comments: [], replies: [replyOf()] })).toBe(
    "Confirm: discard 1 reply?",
  );
});

test("the bar under the diff shows while comments or replies are pending, or the branch has a pull request to review, or a review sent can be restored, or what's being written under a line shows under none, and else not", () => {
  const nothing = {
    comments: [],
    replies: [],
    reviewable: false,
    restorable: undefined,
    writtenNowhere: undefined,
  };

  expect(barShows(nothing)).toBe(false);
  expect([
    barShows({ ...nothing, comments: [pendingOne] }),
    barShows({ ...nothing, replies: [replyOf()] }),
  ]).toStrictEqual([true, true]);
  expect(barShows({ ...nothing, reviewable: true })).toBe(true);
  expect(barShows({ ...nothing, restorable: { comments: [], message: "" } })).toBe(true);
  expect(barShows({ ...nothing, writtenNowhere: "comment" })).toBe(true);
});

test("while what's being written under a line shows under none, the bar says whether it's a new comment or reply or an edit of one saved, and what leaves it says which it discards", () => {
  expect(writtenNowhereSaid("comment")).toStrictEqual({
    note: "The comment being written is no longer in its diffs",
    discard: "Discard comment",
  });
  expect(writtenNowhereSaid("edit")).toStrictEqual({
    note: "The comment being edited is no longer in its diffs",
    discard: "Discard edit",
  });
  expect(writtenNowhereSaid("reply")).toStrictEqual({
    note: "The reply being written is no longer in its diffs",
    discard: "Discard reply",
  });
  expect(writtenNowhereSaid("replyEdit")).toStrictEqual({
    note: "The reply being edited is no longer in its diffs",
    discard: "Discard edit",
  });
});

test("where a comment or a reply is written says which it is, as its buttons do", () => {
  expect(editorSaid).toStrictEqual({
    comment: {
      label: "Review comment",
      placeholder: "Leave a comment",
      cancel: "Cancel review comment",
      save: "Save review comment",
      button: "Comment",
    },
    reply: {
      label: "Reply",
      placeholder: "Leave a reply",
      cancel: "Cancel reply",
      save: "Save reply",
      button: "Reply",
    },
  });
});
