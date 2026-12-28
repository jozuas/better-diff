import { z } from "zod";

import { asideMessage, lateMessage } from "./aside";
import { takenOf, takenWrites } from "./kept-writes";
import { lastReviews } from "./last-reviewed";
import type { LastReviews } from "./last-reviewed";
import { beside, besideOf } from "./messages";
import {
  byId,
  commentId,
  commentPull,
  forPull,
  noReview,
  review,
  reviewComment,
  saidOf,
} from "./review";
import type { Review, ReviewComment } from "./review";
import { finishedOf, isUnfinished } from "./unfinished";

// The key of a workspace's metadata its review is kept under, and the one those of its comments are that
// aren't finished, apart from it: a version of the plugin that can't tell them from the others leaves
// them as they are, rather than send them.
const key = "better-diff.review";
const unfinishedKey = "better-diff.unfinished";

// The one the messages beside its own are kept under, apart from it too, as such a version drops what it
// doesn't know of a review as it changes one.
const besideKey = "better-diff.messages";

// And the one that which pull request each of its comments is for is, where one is for one, apart from it for
// the same reason, by the comment's id.
const whoseKey = "better-diff.comments-pulls";

// A workspace's review as its metadata keeps it, with the numbers of the writes made in it. A version
// of the plugin leaves what it can't read as it is, but what it reads, it keeps without the fields it
// doesn't know. So what an earlier version mustn't take for something else, as a line of another version
// of a file, has to have a value that can't read, as a side of its own, rather than a field it'd drop.
const kept = z.object({ review, taken: takenWrites });
const keptUnfinished = z.array(reviewComment);

const keptBeside = z.object({
  aside: z.array(asideMessage).default([]),
  late: z.array(lateMessage).default([]),
});

const keptWhose = z.array(z.tuple([commentId, commentPull]));

type KeptWhose = z.infer<typeof keptWhose>;

export type Kept = z.infer<typeof kept>;

const nothingKept: Kept = { review: noReview, taken: [] };

// What a workspace keeps for plugins, each under keys of its own.
export type Metadata = Readonly<Record<string, z.core.util.JSONType>>;

// The review a workspace's metadata keeps, or none where it keeps none, or the workspace has no
// metadata. One this version of the plugin can't read, as one a later version kept, is `unreadable`,
// rather than none, as the next change would then be kept in place of it.
export function keptIn(metadata: Metadata | undefined): Kept | "unreadable" {
  const now = kept.safeParse(metadata?.[key] ?? nothingKept).data;
  const unfinished = keptUnfinished.safeParse(metadata?.[unfinishedKey] ?? []).data;
  const messages = keptBeside.safeParse(metadata?.[besideKey] ?? {}).data;
  const whose = keptWhose.safeParse(metadata?.[whoseKey] ?? []).data;

  if (
    now === undefined ||
    unfinished === undefined ||
    messages === undefined ||
    whose === undefined
  ) {
    return "unreadable";
  }

  const pulls = new Map(whose);

  const comments = [...now.review.comments, ...unfinished]
    .toSorted(byId)
    .map((comment) => forPull(comment, pulls.get(comment.id)));

  // Those set aside were kept in the review itself once.
  const { aside } = besideOf(now.review);

  return {
    ...now,
    review: beside(
      { ...now.review, comments },
      { ...messages, aside: [...aside, ...messages.aside] },
    ),
  };
}

// What of a workspace's metadata keeps the review, as the workspace's metadata is set: null for a key
// that's to keep nothing.
export function keeping({
  review: { aside = [], late = [], ...now },
  taken,
}: Kept): Record<typeof key, Kept> &
  Record<typeof unfinishedKey, ReviewComment[] | null> &
  Record<typeof besideKey, z.infer<typeof keptBeside> | null> &
  Record<typeof whoseKey, KeptWhose | null> {
  const unfinished = now.comments.filter(isUnfinished).map(saidOf);

  const whose = now.comments.flatMap(({ id, pullRequest }): KeptWhose =>
    pullRequest === undefined ? [] : [[id, pullRequest]],
  );

  return {
    [key]: { review: { ...now, comments: finishedOf(now.comments).map(saidOf) }, taken },
    [unfinishedKey]: unfinished.length === 0 ? null : unfinished,
    [besideKey]: aside.length + late.length === 0 ? null : { aside, late },
    [whoseKey]: whose.length === 0 ? null : whose,
  };
}

// Whether a workspace with the metadata keeps a review this version of the plugin can't read.
export function isUnreadable(metadata: Metadata): boolean {
  return keptIn(metadata) === "unreadable";
}

// The review in the metadata, as far as it can be read: none of one that can't.
function readIn(metadata: Metadata | undefined): Review {
  const keeps = keptIn(metadata);

  return keeps === "unreadable" ? noReview : keeps.review;
}

// How many comments are pending on a workspace with the metadata, as far as they can be read.
export function pendingIn(metadata: Metadata): number {
  return readIn(metadata).comments.length;
}

// The worktrees as the last reviews were sent of them from a workspace.
export function reviewsIn(metadata?: Metadata): LastReviews {
  return lastReviews.parse(readIn(metadata));
}

// Whether the two are the same worktrees reviewed, as each is read anew from the workspace's metadata:
// null until they're known.
export function sameReviews(one: LastReviews | null, other: LastReviews | null): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

// What a view is told of the review a workspace keeps, as Paseo tells every client of the
// workspace's metadata: the review, and how many of the view's own writes are made in it. Nothing of
// one that can't be read.
export interface Told {
  taken: number;
  review: Review;
}

export function toldIn(metadata: Metadata | undefined, writer: string): Told | undefined {
  const now = keptIn(metadata);

  return now === "unreadable" ? undefined : { taken: takenOf(now, writer), review: now.review };
}
