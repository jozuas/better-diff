import { z } from "zod";

import { noReview, review } from "./review";
import type { Review, ReviewedWorktree } from "./review";

// The key of a workspace's metadata its review is kept under.
const key = "better-diff.review";

// A workspace's review as its metadata keeps it: with the number of the last write made in it of
// each of the views that wrote it last, the latest last, so that a write sent again isn't made
// again, though the plugin's server started again since. Both are kept at once, so the workspace
// never keeps a write's changes without its number, or the number without them.
const kept = z.object({
  review,
  taken: z.array(z.tuple([z.string(), z.int().positive()])),
});

export type Kept = z.infer<typeof kept>;

const stored = z.object({ [key]: kept });

const nothingKept: Kept = { review: noReview, taken: [] };

// What a workspace keeps for plugins, each under keys of its own.
export type Metadata = Readonly<Record<string, z.core.util.JSONType>>;

// The review a workspace's metadata keeps, or none where it keeps none the plugin can read, or the
// workspace has no metadata.
export function keptIn(metadata: Metadata | undefined): Kept {
  const keeps = stored.safeParse(metadata);

  return keeps.success ? keeps.data[key] : nothingKept;
}

// What of a workspace's metadata keeps the review, as the workspace's metadata is set.
export function keeping(now: Kept): z.infer<typeof stored> {
  return { [key]: now };
}

// How many comments are pending on a workspace with the metadata.
export function pendingIn(metadata: Metadata): number {
  return keptIn(metadata).review.comments.length;
}

// The worktree as the last review was sent of it from a workspace, or that none is, as before the
// first.
export type LastReviewed = ReviewedWorktree | "none";

export function reviewedIn(metadata?: Metadata): LastReviewed {
  return keptIn(metadata).review.reviewed ?? "none";
}

// Whether the two are the same worktree reviewed, or neither is any, as each is read anew from the
// workspace's metadata: null until it's known.
export function sameReviewed(one: LastReviewed | null, other: LastReviewed | null): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

// The number of the writer's last write made in the review: none for a writer that's made none, or
// that the workspace no longer keeps the number of.
export function takenOf({ taken }: Kept, writer: string): number {
  return taken.find(([each]) => each === writer)?.[1] ?? 0;
}

// What a view is told of the review a workspace keeps, as Paseo tells every client of the
// workspace's metadata: the review, and how many of the view's own writes are made in it.
export interface Told {
  taken: number;
  review: Review;
}

export function toldIn(metadata: Metadata | undefined, writer: string): Told {
  const now = keptIn(metadata);

  return { taken: takenOf(now, writer), review: now.review };
}
