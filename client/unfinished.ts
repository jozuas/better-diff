import type { Reply } from "../shared/replies";
import type { ReviewComment } from "../shared/review";
import { isUnfinished } from "../shared/unfinished";
import { counted, listed } from "./review-text";
import type { Unsaved } from "./unsaved";

// What marks one that isn't finished, and what's being written, where the others are marked as pending.
export const unfinishedMark = "Unfinished";

// What marks a comment or a reply that's pending.
export function pendingMark(pending: Pick<ReviewComment, "unfinished">): string {
  return isUnfinished(pending) ? unfinishedMark : "Pending";
}

// How many comments, replies, and edits of either aren't finished, so that the review goes without them.
export interface Unfinished {
  comments: number;
  replies: number;
  edits: number;
}

interface Contents {
  comments: readonly Pick<ReviewComment, "id" | "unfinished">[];
  replies: readonly Pick<Reply, "id" | "unfinished">[];
}

// The same, of what's pending, and of what's being written, if anything is that isn't saved: not an edit
// of one that isn't finished itself.
export function unfinishedOf(
  { comments, replies }: Contents,
  unsaved: Unsaved | undefined,
): Unfinished {
  const writing = unsaved?.writing;
  const isNew = writing !== undefined && writing.id === undefined;
  const isComment = writing !== undefined && "target" in writing;
  const edited = (isComment ? comments : replies).find(({ id }) => id === writing?.id);

  return {
    comments: comments.filter(isUnfinished).length + Number(isNew && isComment),
    replies: replies.filter(isUnfinished).length + Number(isNew && !isComment),
    edits: Number(edited !== undefined && !isUnfinished(edited)),
  };
}

// How many there are of them all.
export function unfinishedCount({ comments, replies, edits }: Unfinished): number {
  return comments + replies + edits;
}

// What's said of them as the review goes without them.
export function unfinishedNote(unfinished: Unfinished): string[] {
  const parts = [
    ...counted(unfinished.comments, "comment", "comments"),
    ...counted(unfinished.replies, "reply", "replies"),
    ...counted(unfinished.edits, "edit", "edits"),
  ];

  const are = unfinishedCount(unfinished) === 1 ? "isn't" : "aren't";

  return parts.length === 0 ? [] : [`${listed(parts)} you haven't finished ${are} part of it`];
}

// What a review with nothing to post needs, which finishing a comment or a reply gives it.
export function needsSaid({ comments, replies }: Unfinished): string {
  if (comments + replies === 0) {
    return "Needs a comment or a message";
  }

  const [count, one, several] =
    comments === 0 ? [replies, "reply", "replies"] : [comments, "comment", "comments"];

  return `Finish your ${count === 1 ? one : several}, or add a message`;
}

// What a review that's first for an agent needs, with no comment to send it one.
export function agentNeedsSaid({ comments }: Unfinished): string {
  if (comments === 0) {
    return "Comment on a line to send it to an agent";
  }

  return comments === 1
    ? "Finish your comment to send it to an agent"
    : "Finish your comments to send them to an agent";
}
