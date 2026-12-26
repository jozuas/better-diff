import { expect, test } from "vitest";

import {
  barShows,
  discardLabel,
  editorSaid,
  isDiscardable,
  reviewLabel,
  reviewTitle,
  sendLabel,
  unresolvedLabel,
  writtenNowhereSaid,
} from "./review-text";

const pendingOne = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" } as const;

test("the buttons say how many comments are pending, whether they're being sent, and ask once Discard is pressed", () => {
  expect([reviewLabel(3), reviewTitle(3)]).toStrictEqual(["Review (3)", "REVIEW · 3 PENDING"]);
  expect([reviewLabel(0), reviewTitle(0)]).toStrictEqual(["Review", "REVIEW"]);
  expect([sendLabel(false), sendLabel(true)]).toStrictEqual(["Send feedback", "Sending feedback"]);
  expect(discardLabel(false)).toBe("Discard review");
  expect(discardLabel(true)).toBe("Confirm discard?");
});

test("the bar says how many of the pull request's threads are unresolved, and nothing once none is", () => {
  expect([0, 1, 4].map(unresolvedLabel)).toStrictEqual([undefined, "1 unresolved", "4 unresolved"]);
});

test("the review can be discarded while comments are pending, or its message says something", () => {
  expect(isDiscardable([], "")).toBe(false);
  expect(isDiscardable([pendingOne], "")).toBe(true);
  expect(isDiscardable([], "Fix")).toBe(true);
});

test("the bar under the diff shows while comments are pending, or the branch has a pull request to review, or a review sent can be restored, or what's being written under a line shows under none, and else not", () => {
  const nothing = {
    comments: [],
    reviewable: false,
    restorable: undefined,
    writtenNowhere: undefined,
  };

  expect(barShows(nothing)).toBe(false);
  expect(barShows({ ...nothing, comments: [pendingOne] })).toBe(true);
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
