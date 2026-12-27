import { saved } from "../client/comments";
import type { Editing, ReviewComment } from "../client/comments";
import { changedBy, noReview } from "../shared/review";

// The comments once what's written is saved, as saving it changes them, and the comments themselves
// where it changes nothing.
export function savedIn(
  comments: readonly ReviewComment[],
  editing: Pick<Editing, "target" | "id" | "said">,
  text: string,
  pick?: () => number,
): readonly ReviewComment[] {
  const change = saved(comments, editing, text, pick);

  return change === undefined
    ? comments
    : changedBy({ ...noReview, comments: [...comments] }, [change]).comments;
}

// What a comment is but its id.
export function withoutId({ id: _id, ...comment }: ReviewComment): Omit<ReviewComment, "id"> {
  return comment;
}

// The comment once it's saved, as it's finished then, whether or not it was.
export function finished({ unfinished: _unfinished, ...comment }: ReviewComment): ReviewComment {
  return comment;
}
