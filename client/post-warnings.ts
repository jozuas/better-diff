import type { ThreadsRead } from "../shared/pull-threads";
import type { PostableReview } from "./posting";

// What the question asked before a review's posted warns of by: the pull request as last read, and the
// review as it would be posted.
export interface PostFacts {
  read: Pick<ThreadsRead, "state">;
  review: PostableReview;
}

const states: Record<ThreadsRead["state"], string[]> = {
  open: [],
  merged: ["It's merged already"],
  closed: ["It's closed"],
};

function leftOut(left: number): string[] {
  if (left === 0) {
    return [];
  }

  return [
    left === 1
      ? "1 comment can't be posted and stays pending"
      : `${left} comments can't be posted and stay pending`,
  ];
}

// What the question asked before a review's posted says under it, a line for each thing that matters
// then: a review whose warnings change is asked about again.
export function postWarnings({ read, review }: PostFacts): string[] {
  return [...states[read.state], ...leftOut(review.left.length)];
}
