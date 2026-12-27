import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { skipToken } from "@tanstack/react-query";
import type { SkipToken } from "@tanstack/react-query";

import type { Mark } from "../shared/review";
import type { reviewedRpc } from "../shared/snapshots";
import type { Marked } from "./marks";
import { reviewsKey } from "./review-starts";
import type { ReviewMade } from "./review-starts";
import { sinceReviewRead } from "./since-review";
import type { SinceReviewRead } from "./since-review";

type ReviewedRead = RpcOutput<typeof reviewedRpc>;

// What's read of what's been reviewed, with which reviews and marks it was read of.
export interface ReviewedData extends ReviewedRead {
  reviews: string;
  // The paths of the files marked when it was read.
  asked: string[];
}

interface ReviewedQuery {
  queryKey: string[];
  queryFn: (() => Promise<ReviewedData>) | SkipToken;
}

// What the queries of what of the directory's worktree has been reviewed start with.
export function reviewedOf(directory: string): string[] {
  return [directory, "reviewed"];
}

// The query of what of the directory's worktree has been reviewed, as it is now, by the reviews, once
// they're known: nothing while there's none, and no file is marked.
export function reviewedQuery(
  directory: string,
  { reviews = [], marks }: { reviews: readonly ReviewMade[] | undefined; marks: readonly Mark[] },
  read: (input: RpcInput<typeof reviewedRpc>) => Promise<ReviewedRead>,
): ReviewedQuery {
  const starts = reviews.map(({ start }) => start);
  const key = reviewsKey(reviews);

  return {
    queryKey: [...reviewedOf(directory), key, JSON.stringify([starts, marks])],
    queryFn:
      starts.length === 0 && marks.length === 0
        ? skipToken
        : async () => {
            const { since, marked } = await read({ directory, starts, marks: [...marks] });

            return {
              since,
              marked,
              reviews: key,
              asked: marks.map(({ path }) => path),
            };
          },
  };
}

// The changes since the last review, of what the query has read, unless that's of other reviews.
export function sinceOf(
  reviews: readonly ReviewMade[] | undefined,
  data: ReviewedData | undefined,
  error: Error | null,
): SinceReviewRead {
  const isOfThem = data !== undefined && data.reviews === reviewsKey(reviews);

  return sinceReviewRead(reviews, isOfThem ? data.since : undefined, error);
}

// The files that are as they were marked, once they're read, and whether they're those of the marks
// as they are, rather than of those before them while they're read again.
export interface MarkedRead {
  marked: Marked | undefined;
  // The paths of the files marked when they were read.
  asked: readonly string[];
  latest: boolean;
  // The tree kept that what's changed since the last review goes from, if one is.
  kept: string | undefined;
}

export function markedReadOf(data: ReviewedData | undefined, isPlaceholder: boolean): MarkedRead {
  return {
    marked: data?.marked,
    asked: data?.asked ?? [],
    latest: data !== undefined && !isPlaceholder,
    kept: data?.since?.kept,
  };
}
