import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { asideFor, asideMessage, asideWith, asideWithout, isLeftBehind } from "./aside";
import type { AsideMessage } from "./aside";
import { hash } from "./comparison";
import { checkedOut } from "./kept-base";
import { lastReviews, reviewedLastOn, reviewedNext, reviewedWorktree } from "./last-reviewed";
import type { LastReviewed } from "./last-reviewed";
import { afterPosted } from "./posted-message";
import { asUnfinished, isUnfinished, unfinished } from "./unfinished";

const side = z.enum(["old", "new"]);

// What tells a line apart from the others of its version, as a comment on it was started: its text,
// and those of up to three lines before it and after it there, as far as the part of the diff it was
// started in had them. And once the whole version's been read, what tells more of the lines before it,
// and after it, each written as a few characters. The comment's placed by it as the file changes: on
// its line, or once that's gone, on what's in its place.
const anchor = z.object({
  text: z.string(),
  before: z.array(z.string()),
  after: z.array(z.string()),
  nearby: z.object({ before: z.string(), after: z.string() }).exactOptional(),
});

export type Anchor = z.infer<typeof anchor>;

// The version of a file where a branch left its base, their merge base: by the base's full name, as
// `refs/remotes/origin/main`, which a comment on one of its lines follows, as the branch leaves the
// base elsewhere, as by a rebase, and by its commit as the comment was started.
export const mergeBase = z.object({ ref: z.string(), commit: hash });

export type MergeBase = z.infer<typeof mergeBase>;

// A line of a file, by its number in the version it's in, as the review the agent reads numbers it:
// of the file's uncommitted changes, HEAD, on the old side, or the worktree, on the new one, and
// with a merge base, that, on the old side of the branch's changes. And what tells it apart there. A
// line several have is in each. None of them stages nor unstages, so the line stays the same as the
// file's hunks are staged and unstaged, and shows in whichever of the file's diffs has it. A line
// kept from before comments had anchors stays at its number.
const lineOnSide = {
  side,
  line: z.int().positive(),
  base: mergeBase.exactOptional(),
  anchor: anchor.exactOptional(),
};

// A comment's lines: the line it's on, which it shows under, and for a comment on several lines, as
// GitHub's start line and side, the first of them, which can be on the other side from the last
// inline, as a removed line before an added one is.
export const commentTarget = z.object({
  path: z.string(),
  ...lineOnSide,
  start: z.object(lineOnSide).exactOptional(),
});

export type CommentTarget = z.infer<typeof commentTarget>;

const commentId = z.int().positive();

// A review comment that's pending: kept until it's sent to an agent, and edited or deleted until
// then. Its id tells it apart from the others pending.
export const reviewComment = commentTarget.extend({ id: commentId, body: z.string(), unfinished });

export type ReviewComment = z.infer<typeof reviewComment>;

// A file marked as reviewed, as it was then: its path, and its version there, as git has it, by its
// mode and its blob, or that there was no file. The version is the one the diff it was marked in
// went to, so whichever diffs go to that version show the file as marked, whatever's been staged,
// committed, amended or rebased since. With the worktree last reviewed as it was marked, if one was
// kept, by its tree, beside which the file's content is kept too, for what's changed since to be
// read from.
const mark = z.object({ path: z.string(), version: z.string(), kept: hash.exactOptional() });

export type Mark = z.infer<typeof mark>;

export const marks = z.array(mark);

// How many marks a workspace keeps, the latest.
const marksKept = 500;

// Whom the review's message is written to: an agent, or those on the pull request with the number.
const addressee = z.union([z.literal("agent"), z.int().positive()]);

export type Addressee = z.infer<typeof addressee>;

// A thread of a pull request, by GitHub's ID, that the viewer's been on since it was resolved, or has
// resolved here, and the ID of its last comment then, as one after it is news.
const seenThread = z.object({ thread: z.string(), last: z.string() });

export type SeenThread = z.infer<typeof seenThread>;

// How many of those a workspace keeps, the latest.
const seenKept = 200;

// The review comments pending on a workspace, in the order of their ids, which is the order they
// were made in, and the message they're to be sent with, with whom it was started for, while it says
// anything, and that's known, and the worktree as the last review sent from each branch was of it. And
// the files marked as reviewed, the latest last: none in what a workspace kept before files could be
// marked. And the resolved threads the viewer's been on, the latest last, once there are any. And the
// messages set aside for another, as each was for a pull request the branch didn't have any more, once
// any is. And what the message last said that was posted, which it no longer says, as what's typed may
// still be over that.
export const review = z.object({
  comments: z.array(reviewComment),
  message: z.string(),
  messageTo: addressee.exactOptional(),
  ...lastReviews.shape,
  marks: marks.default([]),
  seen: z.array(seenThread).exactOptional(),
  aside: z.array(asideMessage).exactOptional(),
  posted: z.string().exactOptional(),
});

export type Review = z.infer<typeof review>;

// The review of a workspace that has none.
export const noReview: Review = { comments: [], message: "", marks: [] };

// What a comment written as the text says, without whitespace at either end, or undefined if it
// says nothing, which isn't kept.
export function bodyOf(text: string): string | undefined {
  const body = text.trim();

  return body === "" ? undefined : body;
}

// A change of a workspace's review, as one of its views makes it. Each says what it changes, rather
// than what the whole review becomes, so that two views' changes at once both stand.
export const reviewChange = z.discriminatedUnion("kind", [
  // A comment made: pending after those made before it, unless one already has its id.
  z.object({ kind: z.literal("add"), comment: reviewComment }),
  // What a comment edited says, and whether it's finished then, but where the edit says what the comment
  // said as it started, only while it still does: not once another view has edited or deleted it.
  z.object({
    kind: z.literal("edit"),
    id: commentId,
    body: z.string(),
    said: z.string().exactOptional(),
    unfinished,
  }),
  z.object({ kind: z.literal("delete"), id: commentId }),
  // Comments sent to an agent, which no longer pend, but for those changed since, and the worktree
  // as they were sent of it, which takes the place of the one the review before was sent of on the
  // branch, if one's checked out, and where it couldn't be kept, leaves none, or that one still, as
  // while an agent has threads sent before, whose changes are told since. None of them, where threads
  // of a pull request were sent.
  z.object({
    kind: z.literal("sent"),
    comments: z.array(reviewComment),
    reviewed: z.union([reviewedWorktree, z.literal("still")]).exactOptional(),
    branch: checkedOut.exactOptional(),
  }),
  // The worktree reviewed that's kept without a branch, if one is, kept by the one checked out, unless
  // the one kept by that was reviewed later.
  z.object({ kind: z.literal("branch"), branch: checkedOut }),
  // The message as it's typed, and whom it's for, once that's known, or where the change says what it
  // said, only while it still does.
  z.object({
    kind: z.literal("message"),
    text: z.string(),
    said: z.string().exactOptional(),
    messageTo: addressee.exactOptional(),
  }),
  // A review restored, as one sent: its comments pending again, after those
  // pending, but for those that say what one pending already says on the same lines, and its
  // message, for whom it was, while the review's says nothing.
  z.object({
    kind: z.literal("restore"),
    comments: z.array(reviewComment),
    message: z.string(),
    messageTo: addressee.exactOptional(),
  }),
  // The message set aside, while it's for the pull request with the number, so that another's written.
  z.object({ kind: z.literal("setAside"), to: asideMessage.shape.to }),
  // The message set aside for the pull request with the number, the review's again, while that has none, or
  // one for another pull request, which is set aside then.
  z.object({ kind: z.literal("takeBack"), to: asideMessage.shape.to }),
  // A message for a pull request deleted, set aside or not.
  z.object({ kind: z.literal("forget"), message: asideMessage }),
  // Files marked as reviewed, as they are, and those at the paths unmarked, however they were.
  z.object({ kind: z.literal("mark"), marks }),
  z.object({ kind: z.literal("unmark"), paths: z.array(z.string()) }),
  // A resolved thread the viewer's been on, as it is, or one they resolve.
  z.object({ kind: z.literal("seen"), thread: seenThread }),
]);

export type ReviewChange = z.infer<typeof reviewChange>;

// The order a review has its comments in: that of their ids.
export function byId(comment: ReviewComment, other: ReviewComment): number {
  return comment.id - other.id;
}

// The comments but the one with the id.
function without(comments: readonly ReviewComment[], id: number): ReviewComment[] {
  return comments.filter((comment) => comment.id !== id);
}

// The comments still pending once those sent are: all but those still as they were sent. One
// edited while it was sent stays, as what it says now wasn't, and so does one made then, though it
// has the id of one deleted then, unless it says the same of the same lines.
function unsent(
  comments: readonly ReviewComment[],
  sent: readonly ReviewComment[],
): ReviewComment[] {
  const asSent = new Set(sent.map((comment) => JSON.stringify(comment)));

  return comments.filter((comment) => !asSent.has(JSON.stringify(comment)));
}

// What tells a comment from those that say something else, or are on other lines, whatever its id.
function said(comment: ReviewComment): string {
  return JSON.stringify({ ...comment, id: 0 });
}

// The comments with those restored after them, but for those whose ids they have, or that say what
// one of them says on the same lines.
function restored(
  comments: readonly ReviewComment[],
  more: readonly ReviewComment[],
): ReviewComment[] {
  const ids = new Set(comments.map(({ id }) => id));
  const says = new Set(comments.map(said));

  return [
    ...comments,
    ...more.filter((comment) => !ids.has(comment.id) && !says.has(said(comment))),
  ].toSorted(byId);
}

function edited(
  comments: readonly ReviewComment[],
  { id, body, said: before, ...change }: Extract<ReviewChange, { kind: "edit" }>,
): ReviewComment[] {
  return comments.map((comment) => {
    if (comment.id !== id || (before !== undefined && comment.body !== before)) {
      return comment;
    }

    const { unfinished: _unfinished, ...finished } = { ...comment, body };

    return isUnfinished(change) ? asUnfinished(finished) : finished;
  });
}

// The comments with the one made after them, in the order of their ids, unless one has its id.
function added(comments: readonly ReviewComment[], comment: ReviewComment): ReviewComment[] {
  return comments.some(({ id }) => id === comment.id)
    ? [...comments]
    : [...comments, comment].toSorted(byId);
}

// The review once the worktree given is the last one reviewed on the branch, or while none is checked out.
function reviewedAs(current: Review, branch: string | null, worktree: LastReviewed): Review {
  const { reviewed: _reviewed, reviewedOn: _reviewedOn, ...rest } = current;

  return { ...rest, ...reviewedNext(current, branch, worktree) };
}

// The review once the comments are sent, of the worktree as it was then, if it was kept. The files
// marked stay so, and so do the threads the viewer's been on, but what's changed since then is read from
// the worktree reviewed, rather than from how any was marked before, where that's since one that was the
// same, unless it's still the one it was.
function sentFrom(
  current: Review,
  { comments: sent, reviewed, branch }: Extract<ReviewChange, { kind: "sent" }>,
): Review {
  const left = { ...current, comments: unsent(current.comments, sent) };

  if (reviewed === "still") {
    return left;
  }

  const marksNow = current.marks.map((each) =>
    each.kept === reviewed?.tree ? { path: each.path, version: each.version } : each,
  );

  return reviewedAs({ ...left, marks: marksNow }, branch ?? null, reviewed ?? "none");
}

// The marks with those made after them, each file's of a version once, as many as a workspace keeps.
function markedAlso(before: readonly Mark[], made: readonly Mark[]): Mark[] {
  const again = new Set(made.map(({ path, version }) => JSON.stringify([path, version])));

  return [
    ...before.filter(({ path, version }) => !again.has(JSON.stringify([path, version]))),
    ...made,
  ].slice(-marksKept);
}

// The review once files are marked, or unmarked.
function remarked(
  current: Review,
  change: Extract<ReviewChange, { kind: "mark" | "unmark" }>,
): Review {
  return {
    ...current,
    marks:
      change.kind === "mark"
        ? markedAlso(current.marks, change.marks)
        : current.marks.filter(({ path }) => !change.paths.includes(path)),
  };
}

// The review once its message says the text, for whom that's given, or else for whom it was, as long as
// it says something.
function saying(
  { messageTo: before, ...current }: Review,
  { text, messageTo: given }: { text: string; messageTo?: Addressee },
): Review {
  const wasFor = bodyOf(current.message) === undefined ? undefined : before;
  const messageTo = bodyOf(text) === undefined ? undefined : (given ?? wasFor);
  const now = { ...current, message: text };

  return messageTo === undefined ? now : { ...now, messageTo };
}

// The review once its message is typed, or where that's told, only while it's still what it was typed over.
// It is where that starts with what's been posted since, which neither says any more then.
function typed(
  current: Review,
  { said: over, ...change }: Extract<ReviewChange, { kind: "message" }>,
): Review {
  const { message, posted } = current;

  if (over === undefined || over === message) {
    return saying(current, change);
  }

  return posted !== undefined && afterPosted(over, posted) === message
    ? saying(current, { ...change, text: afterPosted(change.text, posted) ?? change.text })
    : current;
}

// The review with its message set aside, if it's for the pull request with the number.
function settingAside(current: Review, { to }: { to: number }): Review {
  const { message: text, messageTo, aside = [] } = current;

  return messageTo === to
    ? { ...saying(current, { text: "" }), aside: asideWith(aside, { to, text }) }
    : current;
}

// The review without the message among those set aside.
function notAside({ aside: before = [], ...current }: Review, message: AsideMessage): Review {
  const aside = asideWithout(before, message);

  return aside.length === 0 ? current : { ...current, aside };
}

// The review with the message that was set aside for the pull request with the number as its own, unless it
// has one, but for one for another pull request, which is set aside.
function takingBack(current: Review, { to }: { to: number }): Review {
  const { messageTo, aside = [] } = current;
  const back = asideFor(aside, to);
  const left = isLeftBehind(messageTo, to) ? settingAside(current, { to: messageTo }) : current;

  return back === undefined || bodyOf(left.message) !== undefined
    ? current
    : saying(notAside(left, back), { text: back.text, messageTo: to });
}

// The review without the message, set aside or not.
function forgetting(current: Review, { message }: { message: AsideMessage }): Review {
  const isOwn = current.messageTo === message.to && current.message === message.text;

  return notAside(isOwn ? saying(current, { text: "" }) : current, message);
}

// The review with the comments and the message of the one restored.
function withRestored(
  current: Review,
  { comments, message, ...to }: Extract<ReviewChange, { kind: "restore" }>,
): Review {
  const now = { ...current, comments: restored(current.comments, comments) };

  return bodyOf(current.message) === undefined ? saying(now, { ...to, text: message }) : now;
}

// The threads the viewer's been on with one after them, each once, as many as a workspace keeps.
function seenAlso(before: readonly SeenThread[], now: SeenThread): SeenThread[] {
  return [...before.filter(({ thread }) => thread !== now.thread), now].slice(-seenKept);
}

// The review once the change is made.
function changed(current: Review, change: ReviewChange): Review {
  const { comments } = current;

  if (change.kind === "add") {
    return { ...current, comments: added(comments, change.comment) };
  }

  if (change.kind === "edit") {
    return { ...current, comments: edited(comments, change) };
  }

  if (change.kind === "delete") {
    return { ...current, comments: without(comments, change.id) };
  }

  if (change.kind === "sent") {
    return sentFrom(current, change);
  }

  if (change.kind === "branch") {
    return reviewedAs(current, change.branch, reviewedLastOn(current, change.branch));
  }

  if (change.kind === "message") {
    return typed(current, change);
  }

  if (change.kind === "mark" || change.kind === "unmark") {
    return remarked(current, change);
  }

  if (change.kind === "seen") {
    return { ...current, seen: seenAlso(current.seen ?? [], change.thread) };
  }

  if (change.kind === "setAside") {
    return settingAside(current, change);
  }

  if (change.kind === "takeBack") {
    return takingBack(current, change);
  }

  if (change.kind === "forget") {
    return forgetting(current, change);
  }

  return withRestored(current, change);
}

// The review once the changes are made, one after another.
export function changedBy(current: Review, changes: readonly ReviewChange[]): Review {
  let now = current;

  for (const change of changes) {
    now = changed(now, change);
  }

  return now;
}

// One of a view's writes: its changes, and its number among the view's writes, from one in turn.
const reviewWrite = z.object({ write: z.int().positive(), changes: z.array(reviewChange) });

// Makes the changes of a view's writes, in turn, but for those the workspace keeps already, as one
// sent again where the answer was lost, and answers once the workspace keeps the review with them,
// all at once. A view sends every write it hasn't heard is kept, from the first, so the workspace
// never keeps one of them without those before it.
export const reviewChangeRpc = defineRpc({
  name: "review.change",
  input: z.object({
    workspace: z.string(),
    writer: z.string(),
    writes: z.array(reviewWrite),
  }),
  output: z.object({}),
});
