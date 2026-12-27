import type { RpcOutput } from "@getpaseo/plugin";
import { createContext } from "react";

import type { CommittedFile } from "../shared/comparison";
import type { LastReviewed } from "../shared/last-reviewed";
import type { reviewedRpc } from "../shared/snapshots";
import type { SinceReview } from "./committed-files";
import type { Read } from "./compared-model";
import type { Comparison } from "./comparison";
import type { ReviewMade } from "./review-starts";

// The changes since the last review, as read: null where there's none to read them from.
export type SinceReviewRead = Read<SinceReview | null>;

// The tree of the worktree reviewed, if one is known to be.
export function treeReviewed(reviewed?: LastReviewed): string | undefined {
  // Stryker disable next-line ConditionalExpression,StringLiteral: "none" has no tree all the same.
  return reviewed === "none" ? undefined : reviewed?.tree;
}

const nothingReviewed: SinceReviewRead = { isPending: false, data: null, error: null };

// The changes since the last of the reviews, the last first, that they can be read from, once those are
// known, and the trees they go between as their query has them, null where there's none.
export function sinceReviewRead(
  reviews: readonly ReviewMade[] | undefined,
  since: RpcOutput<typeof reviewedRpc>["since"] | undefined,
  error: Error | null,
): SinceReviewRead {
  if (reviews?.length === 0 || since === null) {
    return nothingReviewed;
  }

  const unread = { isPending: error === null, data: undefined, error };

  if (since === undefined) {
    return unread;
  }

  const { start, kept, from, now } = since;
  const reviewed = reviews?.[start];

  return reviewed === undefined
    ? unread
    : { isPending: false, data: { reviewed, kept, from, now }, error: null };
}

// The changes since the last review, as read, of what a tab compares, once that's read: none with a
// head other than the worktree, which is what was reviewed.
export function sinceReviewIn(
  comparison: Comparison | undefined,
  since: SinceReviewRead,
): SinceReviewRead {
  return (comparison?.head ?? null) === null ? since : nothingReviewed;
}

// Commits' row of the changes since the last review: how many files they change, or none where it
// has no row, as there's no review to read them from.
interface SinceReviewRow {
  count: number | undefined;
}

// The changes since the last review, as read, and Commits' row of them, once it's known.
export interface SinceReviewState {
  read: SinceReviewRead;
  row: SinceReviewRow | undefined;
}

export function sinceReviewRow(
  since: SinceReview | null | undefined,
  files: readonly CommittedFile[] | undefined,
): SinceReviewRow | undefined {
  if (since === null) {
    return { count: undefined };
  }

  return since === undefined || files === undefined ? undefined : { count: files.length };
}

// Which review the changes since are of, as Commits' row tells of them: as they're read, or until they
// are, the first they could be.
export function lastSince(
  reviews: readonly ReviewMade[] | undefined,
  { data }: SinceReviewRead,
): ReviewMade["how"] | undefined {
  return (data?.reviewed ?? reviews?.[0])?.how;
}

// What the pull request says of what's changed since the viewer's review of it, and what shows that, or
// moves focus into it.
export interface SinceYours {
  said: string;
  onShow: () => void;
  onInto: () => void;
}

// The panel's, while there's any to say.
export const SinceYoursContext = createContext<SinceYours | undefined>(undefined);

// The panel's.
export const LastSinceContext = createContext<ReviewMade["how"] | undefined>(undefined);

// The changes since the last review, as the panel's read them, whether or not they're selected.
export const SinceReadContext = createContext<SinceReview | null | undefined>(undefined);

// The review that the committed files the view shows changed since, if they're those, whose diffs go to
// the worktree as it is, whether or not what they change is committed.
export const SinceReviewContext = createContext<ReviewMade | undefined>(undefined);
