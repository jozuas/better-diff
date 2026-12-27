import { finishedOf, isUnfinished } from "../shared/unfinished";
import type { ReviewComment, SentReview } from "./comments";

// What goes to an agent: comments, with what the agent's asked with them, and where that's the review's
// message, that, and whom it's for.
export interface Going extends Pick<SentReview, "what" | "comments" | "messageTo"> {
  asks: string;
  message: string | undefined;
}

// The review, but for the comments that aren't finished.
export function reviewGoing({
  comments,
  message,
  messageTo,
}: Pick<SentReview, "comments" | "message" | "messageTo">): Going {
  return { what: "review", comments: finishedOf(comments), asks: message, message, messageTo };
}

// One of its comments, by itself, with a note to the agent: the others stay pending, and so does the
// message.
export function commentGoing(comment: ReviewComment, note: string): Going {
  return {
    what: "comment",
    comments: [comment],
    asks: note,
    message: undefined,
    messageTo: undefined,
  };
}

// What asks which agent to send the comment to, by itself, which one that isn't finished isn't.
export function sendsAlone(
  comment: Pick<ReviewComment, "id" | "unfinished">,
  ask: (id: number) => void,
): (() => void) | undefined {
  return isUnfinished(comment)
    ? undefined
    : () => {
        ask(comment.id);
      };
}

// What restores it, once those of its comments are sent to what's called that.
export function sentOf(
  { what, message = "", messageTo }: Going,
  to: string,
  comments: SentReview["comments"],
): SentReview {
  return { to, what, comments, message, messageTo };
}
