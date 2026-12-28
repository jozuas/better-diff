import { z } from "zod";

import { hash } from "./comparison";
import { checkedOut } from "./kept-base";

// The worktree as it was when a review of it was sent: the tree worktree.keep kept it as, and when
// that was, in milliseconds since 1970, or when threads of its pull request were, where it's of
// those.
export const reviewedWorktree = z.object({
  tree: hash,
  sent: z.int(),
  of: z.literal("threads").exactOptional(),
});

export type ReviewedWorktree = z.infer<typeof reviewedWorktree>;

// The worktree as the last review was sent of it, or that none was, as before the first.
export type LastReviewed = ReviewedWorktree | "none";

// What a workspace keeps of them: the worktree as the last review sent from each branch was of it, by the
// branch. And as the last was that was sent while no branch was checked out, or before they were kept by
// branch, which counts for whichever branch is checked out as it's read, until it's kept by that.
export const lastReviews = z.object({
  reviewed: reviewedWorktree.exactOptional(),
  reviewedOn: z.record(checkedOut, reviewedWorktree).exactOptional(),
});

export type LastReviews = z.infer<typeof lastReviews>;

// How many branches a workspace keeps it of, those reviewed last: as many as worktrees reviewed are kept.
const branchesKept = 16;

function firstSent(one: ReviewedWorktree, other: ReviewedWorktree): number {
  return one.sent - other.sent;
}

// The one that counts on the branch, or while none is checked out: the later of the branch's own and the
// one that's of none.
export function reviewedLastOn(
  { reviewed, reviewedOn = {} }: LastReviews,
  branch: string | null,
): LastReviewed {
  const own = Object.entries(reviewedOn).find(([each]) => each === branch)?.[1];
  const either = [reviewed, own].filter((one) => one !== undefined);

  return either.toSorted(firstSent).at(-1) ?? "none";
}

// What's kept once the one given is the last on the branch, or while none is checked out, in place of the
// one that counted there: the other branches' stay.
export function reviewedNext(
  { reviewedOn = {} }: LastReviews,
  branch: string | null,
  now: LastReviewed,
): LastReviews {
  const others = Object.entries(reviewedOn).filter(([each]) => each !== branch);
  const own = branch === null || now === "none" ? [] : [[branch, now] as const];

  const last = [...others, ...own]
    .toSorted(([, one], [, other]) => firstSent(one, other))
    .slice(-branchesKept);

  return {
    ...(branch === null && now !== "none" && { reviewed: now }),
    ...(last.length > 0 && { reviewedOn: Object.fromEntries(last) }),
  };
}
