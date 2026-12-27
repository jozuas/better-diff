import { expect, test } from "vitest";

import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import {
  barShows,
  changeSaid,
  discardSaid,
  commentSaid,
  editorSaid,
  goesSaid,
  goneFor,
  goneSaid,
  isDiscardable,
  pendingCount,
  pendingSaid,
  reviewLabel,
  reviewTitle,
  savedSaid,
  writtenNowhereSaid,
} from "./review-text";

const pendingOne = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" } as const;

test("the button that opens the review says how many are pending, if any is", () => {
  expect([reviewLabel(3), reviewLabel(0)]).toStrictEqual(["Review (3)", "Review"]);
});

test("the review's headed with the pull request it's of, if any, and what's pending", () => {
  const { pullRequest: none } = { pullRequest: undefined };
  const nothing = { comments: [], replies: [] };
  const two = { comments: [pendingOne, pendingOne], replies: [replyOf()] };

  expect([
    reviewTitle(nothing, none),
    reviewTitle(nothing, { number: 12 }),
    reviewTitle(two, none),
    reviewTitle(two, { number: 12 }),
  ]).toStrictEqual([
    "REVIEW",
    "REVIEW OF #12",
    "REVIEW · 2 comments, 1 reply",
    "REVIEW OF #12 · 2 comments, 1 reply",
  ]);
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

test("the review can be discarded while comments or replies are pending, or its message says something", () => {
  const nothing = { comments: [], replies: [] };

  expect(isDiscardable(nothing, "")).toBe(false);
  expect(isDiscardable({ ...nothing, comments: [pendingOne] }, "")).toBe(true);
  expect(isDiscardable({ ...nothing, replies: [replyOf()] }, "")).toBe(true);
  expect(isDiscardable(nothing, "Fix")).toBe(true);
});

test("discarding the review asks once it's pressed, and says how much it deletes where replies are pending", () => {
  const comments = [pendingOne];

  expect(discardSaid(false, { comments, replies: [replyOf()] })).toStrictEqual({
    label: "Discard review",
    look: "plain",
    does: "Discard review",
    leaves: "Close",
  });
  expect(discardSaid(true, { comments, replies: [] })).toStrictEqual({
    label: "Confirm discard?",
    look: "armed",
    does: "Discard",
    leaves: "Keep",
  });
  expect(discardSaid(true, { comments, replies: [replyOf(), replyOf({ id: 2 })] }).label).toBe(
    "Confirm: discard 1 comment and 2 replies?",
  );
  expect(discardSaid(true, { comments: [], replies: [replyOf()] }).label).toBe(
    "Confirm: discard 1 reply?",
  );
});

test("the bar under the diff shows while comments or replies are pending, or the branch has a pull request, though it can't be reviewed yet, or a review sent can be restored, or what's being written under a line shows under none, and else not", () => {
  const nothing = {
    comments: [],
    replies: [],
    hasPull: false,
    reviewable: false,
    restorable: undefined,
    writtenNowhere: undefined,
  };

  expect(barShows(nothing)).toBe(false);
  expect([
    barShows({ ...nothing, comments: [pendingOne] }),
    barShows({ ...nothing, replies: [replyOf()] }),
  ]).toStrictEqual([true, true]);
  expect([
    barShows({ ...nothing, hasPull: true }),
    barShows({ ...nothing, reviewable: true }),
  ]).toStrictEqual([true, true]);
  expect(
    barShows({
      ...nothing,
      restorable: { to: "Reviewer", comments: [], message: "", messageTo: undefined },
    }),
  ).toBe(true);
  expect(barShows({ ...nothing, writtenNowhere: "comment" })).toBe(true);
});

test("while what's being written under a line shows under none, the bar says whether it's a new comment or reply or an edit of one saved, and what shows it and what leaves it say which it is", () => {
  expect(writtenNowhereSaid("comment")).toStrictEqual({
    note: "The comment being written is no longer in its diffs. Comment on another line to go on with it",
    show: "Show comment",
    discard: "Discard comment",
  });
  expect(writtenNowhereSaid("edit")).toStrictEqual({
    note: "The comment being edited is no longer in its diffs",
    show: "Show edit",
    discard: "Discard edit",
  });
  expect(writtenNowhereSaid("reply")).toStrictEqual({
    note: "The reply being written is no longer in its diffs",
    show: "Show reply",
    discard: "Discard reply",
  });
  expect(writtenNowhereSaid("replyEdit")).toStrictEqual({
    note: "The reply being edited is no longer in its diffs",
    show: "Show edit",
    discard: "Discard edit",
  });
});

test("where a comment or a reply is written says which it is, as its buttons do, and where it goes, where there's a pull request", () => {
  const comment = {
    label: "Review comment",
    placeholder: "Leave a comment",
    cancel: "Cancel review comment",
    save: "Save review comment",
    button: "Comment",
  };

  const posted = {
    goes: "Posted with your review",
    locked: "The conversation is locked: this can't be posted",
  };

  expect(editorSaid).toStrictEqual({
    comment,
    pullComment: {
      ...comment,
      button: "Add comment",
      goes: "Sent with your review",
      locked: "Sent to an agent with your review. The conversation is locked: this can't be posted",
    },
    theirComment: { ...comment, button: "Add comment", ...posted },
    reply: {
      label: "Reply",
      placeholder: "Leave a reply",
      cancel: "Cancel reply",
      save: "Save reply",
      button: "Add reply",
      ...posted,
    },
  });
});

test("a box says where what's written goes, or what there is to say of that, but while nothing can be posted, as the conversation is locked, that, unless its line is gone", () => {
  const said = { goes: "There", locked: "Nowhere" };
  const unlocked = { isLocked: false, canWrite: false };
  const { none } = { none: undefined };
  const [gone, unpushed] = [goneSaid, "Push it"].map((each) => ({ said: each, isWarning: false }));
  const notes = [none, unpushed, gone];

  expect(notes.map((note) => goesSaid(said, note, none))).toStrictEqual([
    "There",
    "Push it",
    goneSaid,
  ]);
  expect(notes.map((note) => goesSaid(said, note, unlocked))).toStrictEqual([
    "There",
    "Push it",
    goneSaid,
  ]);
  expect(
    notes.map((note) => goesSaid(said, note, { isLocked: true, canWrite: true })),
  ).toStrictEqual(["There", "Push it", goneSaid]);
  expect(notes.map((note) => goesSaid(said, note, { ...unlocked, isLocked: true }))).toStrictEqual([
    "Nowhere",
    "Nowhere",
    goneSaid,
  ]);
});

test("a comment's box says that it's posted once the pull request's known to be a colleague's, as a review of one's own can go to an agent", () => {
  const { none } = { none: undefined };

  const pullRequest = {
    number: 12,
    branch: "fix-login",
    base: "main",
    repository: "octo/sample",
    host: "github.com",
    isGitHub: true,
  };

  expect([
    commentSaid({ pullRequest: none, read: none }),
    commentSaid({ pullRequest, read: none }),
    commentSaid({ pullRequest, read: threadsRead({ isOwn: true }) }),
    commentSaid({ pullRequest, read: threadsRead({ isOwn: false }) }),
  ]).toStrictEqual([
    editorSaid.comment,
    editorSaid.pullComment,
    editorSaid.pullComment,
    editorSaid.theirComment,
  ]);
});

test("what's read out once a comment or a reply is saved says which, and that a reply's to resolve its thread", () => {
  expect([
    savedSaid(editorSaid.theirComment, false),
    savedSaid(editorSaid.reply, false),
    savedSaid(editorSaid.reply, true),
  ]).toStrictEqual(["Review comment saved", "Reply saved", "Reply saved, resolves once posted"]);
});

test("a comment on what's in the place of its lines says that they've changed, or been removed", () => {
  expect([
    changeSaid({ how: "changed", isSeveral: false }),
    changeSaid({ how: "removed", isSeveral: false }),
    changeSaid({ how: "changed", isSeveral: true }),
    changeSaid({ how: "removed", isSeveral: true }),
  ]).toStrictEqual([
    "Its line's changed since",
    "Its line's been removed since",
    "Its lines have changed since",
    "Its lines have been removed since",
  ]);
});

test("a comment nothing's in the place of the lines of says so, and what's left to do with it", () => {
  expect(goneFor).toBe("No longer in its diffs: delete it, as it can't be sent");
});
