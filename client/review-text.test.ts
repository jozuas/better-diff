import { expect, test } from "vitest";

import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { lateItem } from "../test/review-parts";
import { nothingLeft } from "./left-behind";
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
  keptSaid,
  pendingSaid,
  reviewLabel,
  reviewTitle,
  savedSaid,
  setAsideSaid,
} from "./review-text";

const pendingOne = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" } as const;

test("the button that opens the review says how many are pending, if any is, with the comments and the replies for another pull request", () => {
  const nothing = { comments: [], replies: [], left: { pending: 0 } };

  expect([
    reviewLabel(nothing),
    reviewLabel({ ...nothing, comments: [pendingOne], replies: [replyOf()] }),
    reviewLabel({ comments: [pendingOne], replies: [replyOf()], left: { pending: 2 } }),
  ]).toStrictEqual(["Review", "Review (2)", "Review (4)"]);
});

test("the review's headed with the pull request it's of, if any, and how many it has of what", () => {
  const { pullRequest: none } = { pullRequest: undefined };
  const nothing = { comments: 0, replies: 0, unfinished: 0 };
  const two = { comments: 2, replies: 1, unfinished: 0 };

  expect([
    reviewTitle(nothing, none),
    reviewTitle(nothing, { number: 12 }),
    reviewTitle(two, none),
    reviewTitle(two, { number: 12 }),
    reviewTitle({ ...two, unfinished: 2 }, none),
    reviewTitle({ ...nothing, unfinished: 1 }, none),
  ]).toStrictEqual([
    "REVIEW",
    "REVIEW OF #12",
    "REVIEW · 2 comments, 1 reply",
    "REVIEW OF #12 · 2 comments, 1 reply",
    "REVIEW · 2 comments, 1 reply, 2 unfinished",
    "REVIEW · 1 unfinished",
  ]);
});

test("comments and replies pending are each counted by what they're called", () => {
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

test("the bar under the diff shows while comments or replies are pending, or the branch has a pull request, though it can't be reviewed yet, or something was written for one, or for another, or came late, or a review sent can be restored, and else not", () => {
  const nothing = {
    comments: [],
    replies: [],
    hasPull: false,
    reviewable: false,
    messageTo: undefined,
    left: nothingLeft,
    restorable: undefined,
  };

  expect(barShows(nothing)).toBe(false);
  expect(barShows({ ...nothing, messageTo: "agent" })).toBe(false);
  expect([
    barShows({ ...nothing, comments: [pendingOne] }),
    barShows({ ...nothing, replies: [replyOf()] }),
  ]).toStrictEqual([true, true]);
  expect([
    barShows({ ...nothing, hasPull: true }),
    barShows({ ...nothing, reviewable: true }),
    barShows({ ...nothing, messageTo: 12 }),
    barShows({
      ...nothing,
      left: { ...nothingLeft, groups: [{ number: "12", heading: "", page: undefined, items: [] }] },
    }),
    barShows({ ...nothing, left: { ...nothingLeft, late: [lateItem("Hm")] } }),
  ]).toStrictEqual([true, true, true, true, true]);
  expect(
    barShows({
      ...nothing,
      restorable: {
        what: "review",
        to: "Reviewer",
        comments: [],
        message: "",
        messageTo: undefined,
      },
    }),
  ).toBe(true);
});

test("what's being written that's set aside is said to be kept, and where nothing can show it any more, to be in the review, as what it is", () => {
  const target = { path: "a.txt", side: "new", line: 3 } as const;
  const comment = { target, id: undefined, where: "line" } as const;

  const reply = {
    pullRequest: "https://github.com/octo/sample/pull/12",
    thread: "t1",
    id: undefined,
    said: "",
    where: "line",
  } as const;

  expect([comment, reply].map(keptSaid)).toStrictEqual([
    "Review comment kept, unfinished",
    "Reply kept, unfinished",
  ]);
  expect(
    [comment, { ...comment, id: 1 }, reply, { ...reply, id: 1 }].map(setAsideSaid),
  ).toStrictEqual([
    "The comment you were writing is no longer in its diffs. It's in the review, unfinished.",
    "The comment you were editing is no longer in its diffs. It's in the review, unfinished.",
    "The reply you were writing is no longer in its diffs. It's in the review, unfinished.",
    "The reply you were editing is no longer in its diffs. It's in the review, unfinished.",
  ]);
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
      locked: "Goes to an agent with your review. The conversation is locked: this can't be posted",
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

test("a box says where what's written goes, or what there is to say of that, but while nothing can be posted, as the conversation is locked, that, unless that's not all there is to say, as where its line is gone", () => {
  const said = { goes: "There", locked: "Nowhere" };
  const unlocked = { isLocked: false, canWrite: false };
  const { none } = { none: undefined };
  const unpushed = { said: "Push it", isWarning: false };
  const gone = { said: goneSaid, isWarning: false, isAll: true } as const;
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

test("a comment nothing's in the place of the lines of says so, and that it can't be sent", () => {
  expect(goneFor).toBe("No longer in its diffs, so it can't be sent");
});
