import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useMemo } from "react";

import { committedFilesRpc } from "../shared/comparison";
import type { Mark } from "../shared/review";
import { reviewedRpc } from "../shared/snapshots";
import { betweenReviews, committedFilesQuery } from "./committed-files";
import type { ReviewMade } from "./review-starts";
import { markedReadOf, reviewedQuery, sinceOf } from "./reviewed-query";
import type { MarkedRead, ReviewedData } from "./reviewed-query";
import { sinceReviewRow } from "./since-review";
import type { SinceReviewState } from "./since-review";

interface ReadReviewedProps {
  directory: string;
  // The reviews what's changed since can go from, the last first, once they're known.
  reviews: readonly ReviewMade[] | undefined;
  // The files marked as reviewed.
  marks: readonly Mark[];
  // Whether the worktree's changes are listed, before which what's read since could be out of date
  // without the panel being told.
  listed: boolean;
  children: (since: SinceReviewState, marked: MarkedRead) => ReactElement;
}

// What of the worktree has been reviewed: the changes since the last review, and the files that are
// as they were marked, read again whenever the worktree changes, for what's rendered with them. What
// was read last stays while it's read again with other files marked.
export function ReadReviewed({
  directory,
  reviews,
  marks,
  listed,
  children,
}: ReadReviewedProps): ReactElement {
  const readNow = useRpc(reviewedRpc);
  const listFiles = useRpc(committedFilesRpc);

  const { data, error, isPlaceholderData } = useQuery({
    ...reviewedQuery(directory, { reviews, marks }, readNow),
    enabled: listed,
    placeholderData: (previous: ReviewedData | undefined) => previous,
  });

  const read = useMemo(() => sinceOf(reviews, data, error), [reviews, data, error]);
  const between = betweenReviews(read.data);

  const files = useQuery({
    ...committedFilesQuery(directory, between, listFiles),
    enabled: between !== undefined,
  });

  const row = useMemo(() => sinceReviewRow(read.data, files.data), [read.data, files.data]);

  return <>{children({ read, row }, markedReadOf(data, isPlaceholderData))}</>;
}
