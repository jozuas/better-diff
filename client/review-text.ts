import type { LineChange } from "../shared/placing";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import type { TextLook } from "./actions";
import type { ReviewComment, SentReview } from "./comments";
import type { WrittenNowhere } from "./placing";
import type { PullRead } from "./pull-context";

// What's pending: comments, and replies to the pull request's threads.
export interface PendingContents {
  comments: readonly ReviewComment[];
  replies: readonly Reply[];
}

// What's said of what's pending, beside it, and whether that's to be looked at.
export interface Note {
  said: string;
  isWarning: boolean;
}

// What's said of a comment whose line none of its file's diffs has now, nor anything in its place, as it's
// written, and of one pending, with what's left to do with it.
export const goneSaid = "No longer in its diffs";
export const goneFor = `${goneSaid}: delete it, as it can't be sent`;

// What's said of a comment on what's in the place of the lines it was made on.
export function changeSaid({ how, isSeveral }: Pick<LineChange, "how" | "isSeveral">): string {
  const lines = isSeveral ? "lines have" : "line's";

  return how === "removed" ? `Its ${lines} been removed since` : `Its ${lines} changed since`;
}

// How many comments and replies are pending.
export function pendingCount({ comments, replies }: PendingContents): number {
  return comments.length + replies.length;
}

// That many of something, by what one and several are called: nothing of none.
function counted(count: number, one: string, several: string): string[] {
  return count === 0 ? [] : [`${count} ${count === 1 ? one : several}`];
}

// That many comments and replies.
function pendingParts(comments: number, replies: number): string[] {
  return [...counted(comments, "comment", "comments"), ...counted(replies, "reply", "replies")];
}

// What's said of that many comments and replies pending, as on a workspace's row in Paseo's sidebar.
export function pendingSaid(comments: number, replies: number): string {
  return pendingParts(comments, replies).join(" and ");
}

// What the button that opens the review says: how many are pending, if any is.
export function reviewLabel(pending: number): string {
  return pending === 0 ? "Review" : `Review (${pending})`;
}

// What the review's headed with: which pull request it's of, if any, and what's pending.
export function reviewTitle(
  { comments, replies }: PendingContents,
  pullRequest: Pick<PullRequest, "number"> | undefined,
): string {
  const title = pullRequest === undefined ? "REVIEW" : `REVIEW OF #${pullRequest.number}`;
  const pending = pendingParts(comments.length, replies.length).join(", ");

  return pending === "" ? title : `${title} · ${pending}`;
}

// Whether there's a review to open: something pending, or a pull request that can be reviewed.
export function isReviewing({
  reviewable,
  ...pending
}: PendingContents & Pick<BarContents, "reviewable">): boolean {
  return pendingCount(pending) > 0 || reviewable;
}

// What the bar under the diff has: what's pending, whether the branch has a pull request, and whether
// that can be reviewed, the review last sent, while it can be restored, and what's being written under a
// line while it shows under none, if anything.
export interface BarContents extends PendingContents {
  hasPull: boolean;
  reviewable: boolean;
  restorable: SentReview | undefined;
  writtenNowhere: WrittenNowhere | undefined;
}

// Whether the bar under the diff has anything: while the branch has a pull request, or there's a review
// to open, or a review sent can be restored, or what's being written under a line shows under none.
export function barShows({ hasPull, restorable, writtenNowhere, ...review }: BarContents): boolean {
  return hasPull || isReviewing(review) || restorable !== undefined || writtenNowhere !== undefined;
}

// What the bar says while what's being written under a line shows under none, and what its buttons say:
// the one that goes on with it where it's listed, where it is, and the one that leaves it, as Cancel
// does. A new comment, which nothing lists, goes on once another line's commented on, and is discarded,
// and an edit of one saved is, the comment staying pending as it was saved.
interface NowhereSaid {
  note: string;
  show: string;
  discard: string;
}

const nowhereSaid: Record<WrittenNowhere, NowhereSaid> = {
  comment: {
    note: "The comment being written is no longer in its diffs. Comment on another line to go on with it",
    show: "Show comment",
    discard: "Discard comment",
  },
  edit: {
    note: "The comment being edited is no longer in its diffs",
    show: "Show edit",
    discard: "Discard edit",
  },
  reply: {
    note: "The reply being written is no longer in its diffs",
    show: "Show reply",
    discard: "Discard reply",
  },
  replyEdit: {
    note: "The reply being edited is no longer in its diffs",
    show: "Show edit",
    discard: "Discard edit",
  },
};

export function writtenNowhereSaid(written: WrittenNowhere): NowhereSaid {
  return nowhereSaid[written];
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
      locked: `Sent to an agent with your review. ${locked}`,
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

// Where the box says what's written goes, with what there is to say of where the comment does on the pull
// request, if anything: that it's nowhere, as its line is gone, or else that nothing can be posted, as the
// pull request is locked, or what there is.
export function goesSaid(
  said: Pick<EditorSaid, "goes" | "locked">,
  written: Note | undefined,
  read: Pick<ThreadsRead, "isLocked"> | undefined,
): string | undefined {
  return read?.isLocked === true && written?.said !== goneSaid
    ? said.locked
    : (written?.said ?? said.goes);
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
