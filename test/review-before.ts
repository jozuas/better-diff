import * as fc from "fast-check";

import type { Mark, Review } from "../shared/review";
import { addressee, asideMessage } from "./aside";
import { commentBody, reviewComments } from "./comments";
import { mark } from "./marks";
import { reviewedOn, reviewedWorktree } from "./review-parts";

// A review with comments, of worktrees reviewed before, if any was.
export const reviewBefore: fc.Arbitrary<Review> = fc.record(
  {
    comments: reviewComments,
    message: commentBody,
    messageTo: addressee,
    reviewed: reviewedWorktree,
    reviewedOn,
    marks: fc.array(mark, { maxLength: 6 }),
    aside: fc.array(asideMessage, { maxLength: 3 }),
  },
  { requiredKeys: ["comments", "message", "marks"], noNullPrototype: true },
);

// What tells a file marked as one version from the same file marked as another.
export function markedAs({ path, version }: Mark): string {
  return JSON.stringify([path, version]);
}
