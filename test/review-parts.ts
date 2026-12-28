import * as fc from "fast-check";

import type { LateItem } from "../client/left-behind";
import type { LastReviews, ReviewedWorktree } from "../shared/last-reviewed";
import type { ReviewChange, SeenThread } from "../shared/review";

// The worktree as a review was sent of it.
export const reviewedWorktree: fc.Arbitrary<ReviewedWorktree> = fc.record(
  { tree: fc.constantFrom("7777aaaa", "8888bbbb"), sent: fc.integer({ min: 0, max: 3 }) },
  { noNullPrototype: true },
);

// A branch checked out, one of a few.
export const branch = fc.constantFrom("refs/heads/fix-login", "refs/heads/typo");

// The change that has what's kept without a branch be kept by one.
export const keptByBranch: fc.Arbitrary<ReviewChange> = fc.record(
  { kind: fc.constant("branch" as const), branch },
  { noNullPrototype: true },
);

// The worktrees last reviewed on a few branches.
export const reviewedOn = fc.dictionary(branch, reviewedWorktree, {
  minKeys: 1,
  noNullPrototype: true,
});

// What a workspace keeps of the worktrees last reviewed, on those, and without a branch.
export const lastReviews: fc.Arbitrary<LastReviews> = fc.record(
  { reviewed: reviewedWorktree, reviewedOn },
  { requiredKeys: [], noNullPrototype: true },
);

// The page of a pull request, one of a few, two of which have one number.
export const commentPull = fc.constantFrom(
  "https://github.com/octo/sample/pull/12",
  "https://github.com/octo/sample/pull/22",
  "https://github.com/octo/other/pull/12",
);

// A resolved thread the viewer's been on, one of a few, with one of a few comments its last then.
export const seenThread: fc.Arbitrary<SeenThread> = fc.record(
  { thread: fc.constantFrom("t1", "t2", "t3"), last: fc.constantFrom("c1", "c2") },
  { noNullPrototype: true },
);

// How many of a review's aren't finished, where all are.
export const noneUnfinished = { comments: 0, replies: 0, edits: 0 };

// A message that came late, as the review lists it.
export function lateItem(body: string): LateItem {
  return {
    place: `late:${body}`,
    kind: "message",
    body,
    onUse: () => {},
    onDelete: () => {},
  };
}
