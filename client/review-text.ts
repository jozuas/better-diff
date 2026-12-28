import type { LineChange } from "../shared/placing";
import type { PullRequest } from "../shared/pull-request";
import { isLockedOut } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import type { Addressee } from "../shared/review";
import type { TextLook } from "./actions";
import type { BeingWritten } from "./being-written";
import type { ReviewComment, SentReview } from "./comments";
import type { LeftBehind } from "./left-behind";
import type { PullRead } from "./pull-context";

// What's pending: comments, and replies to the pull request's threads.
export interface PendingContents {
  comments: readonly ReviewComment[];
  replies: readonly Reply[];
}

// What's said of what's pending, beside it, and whether that's to be looked at, and whether it's all there
// is to say, though nothing can be posted, as the pull request's conversation is locked.
export interface Note {
  said: string;
  isWarning: boolean;
  isAll?: true;
}

// What's said of a comment whose line none of its file's diffs has now, nor anything in its place, as it's
// written, and of one pending, with what comes of that.
export const goneSaid = "No longer in its diffs";
export const goneFor = `${goneSaid}, so it can't be sent`;

// What's said of a comment on what's in the place of the lines it was made on.
export function changeSaid({ how, isSeveral }: Pick<LineChange, "how" | "isSeveral">): string {
  const lines = isSeveral ? "lines have" : "line's";

  return how === "removed" ? `Its ${lines} been removed since` : `Its ${lines} changed since`;
}

// How many comments and replies are pending.
function pendingCount({ comments, replies }: PendingContents): number {
  return comments.length + replies.length;
}

// That many of something, by what one and several are called: nothing of none.
export function counted(count: number, one: string, several: string): string[] {
  return count === 0 ? [] : [`${count} ${count === 1 ? one : several}`];
}

// What there is, one after another, as "3 comments, 1 reply and the message": nothing of nothing.
export function listed(parts: readonly string[]): string {
  const last = parts.at(-1) ?? "";

  return parts.length < 2 ? last : `${parts.slice(0, -1).join(", ")} and ${last}`;
}

// That many comments and replies.
function pendingParts(comments: number, replies: number): string[] {
  return [...counted(comments, "comment", "comments"), ...counted(replies, "reply", "replies")];
}

// What's said of that many comments and replies pending, as on a workspace's row in Paseo's sidebar.
export function pendingSaid(comments: number, replies: number): string {
  return pendingParts(comments, replies).join(" and ");
}

// That many comments and replies pending, and what's so of them, by whether that's one: nothing of none.
export function pendingAre(
  comments: number,
  replies: number,
  one: string,
  several: string,
): string[] {
  const count = comments + replies;

  return count === 0 ? [] : [`${pendingSaid(comments, replies)} ${count === 1 ? one : several}`];
}

// What the button that opens the review says: how many comments and replies are pending, if any is, as the
// workspace's row in Paseo's sidebar does, those written for other pull requests among them.
export function reviewLabel(
  contents: PendingContents & { left: Pick<LeftBehind, "pending"> },
): string {
  const pending = pendingCount(contents) + contents.left.pending;

  return pending === 0 ? "Review" : `Review (${pending})`;
}

// What the review's headed with: which pull request it's of, if any, and how many comments, replies and
// unfinished ones of either it has.
export function reviewTitle(
  { comments, replies, unfinished }: { comments: number; replies: number; unfinished: number },
  pullRequest: Pick<PullRequest, "number"> | undefined,
): string {
  const title = pullRequest === undefined ? "REVIEW" : `REVIEW OF #${pullRequest.number}`;

  const pending = [
    ...pendingParts(comments, replies),
    ...(unfinished === 0 ? [] : [`${unfinished} unfinished`]),
  ].join(", ");

  return pending === "" ? title : `${title} · ${pending}`;
}

// Whether there's a review to open: something pending, a pull request that can be reviewed, or what was
// written for one, the branch's or another, or came late, as only the review shows that.
export function isReviewing({
  reviewable,
  messageTo,
  left,
  ...pending
}: PendingContents & Pick<BarContents, "reviewable" | "messageTo" | "left">): boolean {
  const isForOne = (messageTo ?? "agent") !== "agent" || left.groups.length > 0;

  return pendingCount(pending) > 0 || reviewable || isForOne || left.late.length > 0;
}

// What the bar under the diff has: what's pending, whether the branch has a pull request, and whether
// that can be reviewed, whom the review's message is for, if it has one, what was written for other pull
// requests, and the review last sent, while it can be restored.
export interface BarContents extends PendingContents {
  hasPull: boolean;
  reviewable: boolean;
  messageTo: Addressee | undefined;
  left: LeftBehind;
  restorable: SentReview | undefined;
}

// Whether the bar under the diff has anything: while the branch has a pull request, or there's a review
// to open, or a review sent can be restored.
export function barShows({ hasPull, restorable, ...review }: BarContents): boolean {
  return hasPull || isReviewing(review) || restorable !== undefined;
}

// What's said as what's being written is set aside, as nothing can show it any more.
export function setAsideSaid(writing: BeingWritten): string {
  const kind = "target" in writing ? "comment" : "reply";
  const doing = writing.id === undefined ? "writing" : "editing";

  return `The ${kind} you were ${doing} is no longer in its diffs. It's in the review, unfinished.`;
}

// What a text box a comment or a reply is written in says: what it's called, what it shows while it's
// empty, what its buttons that leave it and save it are called, and the second one says, and where what's
// written goes, where that's a pull request.
export interface EditorSaid {
  label: string;
  placeholder: string;
  cancel: string;
  save: string;
  button: string;
  goes?: string;
  // The same while the pull request's conversation is locked.
  locked?: string;
}

const comment = {
  label: "Review comment",
  placeholder: "Leave a comment",
  cancel: "Cancel review comment",
  save: "Save review comment",
  button: "Comment",
};

const locked = "The conversation is locked: this can't be posted";
const posted = { goes: "Posted with your review", locked };

// What's read out once what's written there is saved, by what it's called, and whether that's a reply
// that's to resolve its thread.
export function savedSaid({ label }: Pick<EditorSaid, "label">, isResolving: boolean): string {
  return isResolving ? `${label} saved, resolves once posted` : `${label} saved`;
}

// By what's written: a comment, one on a branch with a pull request, whose review goes to an agent or to
// that, one on a colleague's, whose goes to that, or a reply, which is always to a thread of one's.
export const editorSaid: Record<"comment" | "pullComment" | "theirComment" | "reply", EditorSaid> =
  {
    comment,
    pullComment: {
      ...comment,
      button: "Add comment",
      goes: "Sent with your review",
      locked: `Goes to an agent with your review. ${locked}`,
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
  };

// What's read out as what's being written is set aside for another.
export function keptSaid(writing: BeingWritten): string {
  const { label } = editorSaid["target" in writing ? "comment" : "reply"];

  return `${label} kept, unfinished`;
}

// Where the box says what's written goes, with what there is to say of where the comment does on the pull
// request, if anything: that it's nowhere, as its line is gone, or on another, or else that nothing can be
// posted, as the pull request is locked, or what there is.
export function goesSaid(
  said: Pick<EditorSaid, "goes" | "locked">,
  written: Note | undefined,
  read: Parameters<typeof isLockedOut>[0],
): string | undefined {
  return isLockedOut(read) && written?.isAll !== true ? said.locked : (written?.said ?? said.goes);
}

// What the box a comment is written in says, by the branch's pull request, if it has one, and whose it is,
// once that's read.
export function commentSaid({
  pullRequest,
  read,
}: Pick<PullRead, "pullRequest" | "read">): EditorSaid {
  if (pullRequest === undefined) {
    return editorSaid.comment;
  }

  return read?.isOwn === false ? editorSaid.theirComment : editorSaid.pullComment;
}

// What the button that discards the review says, and what the strip of keys says pressing it does, and
// Escape.
interface DiscardSaid {
  label: string;
  look: TextLook;
  does: string;
  leaves: string;
}

// The same as it is, or as it asks once it's pressed: where replies are pending, with how many of each it
// deletes, as those show under the pull request's threads rather than among the comments.
export function discardSaid(armed: boolean, { comments, replies }: PendingContents): DiscardSaid {
  if (!armed) {
    return { label: "Discard review", look: "plain", does: "Discard review", leaves: "Close" };
  }

  const label =
    replies.length === 0
      ? "Confirm discard?"
      : `Confirm: discard ${pendingSaid(comments.length, replies.length)}?`;

  return { label, look: "armed", does: "Discard", leaves: "Keep" };
}

// Whether there's anything to discard of the review: something pending, or a message typed.
export function isDiscardable(pending: PendingContents, message: string): boolean {
  return pendingCount(pending) > 0 || message !== "";
}
