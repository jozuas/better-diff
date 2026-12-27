import * as fc from "fast-check";

import type { ReviewedWorktree, SeenThread } from "../shared/review";

// The worktree as a review was sent of it.
export const reviewedWorktree: fc.Arbitrary<ReviewedWorktree> = fc.record(
  { tree: fc.constantFrom("7777aaaa", "8888bbbb"), sent: fc.integer({ min: 0, max: 3 }) },
  { noNullPrototype: true },
);

// A resolved thread the viewer's been on, one of a few, with one of a few comments its last then.
export const seenThread: fc.Arbitrary<SeenThread> = fc.record(
  { thread: fc.constantFrom("t1", "t2", "t3"), last: fc.constantFrom("c1", "c2") },
  { noNullPrototype: true },
);

// How many of a review's aren't finished, where all are.
export const noneUnfinished = { comments: 0, replies: 0, edits: 0 };
