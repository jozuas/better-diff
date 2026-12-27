import { skipToken } from "@tanstack/react-query";
import type { SkipToken } from "@tanstack/react-query";

import { reviewsIn } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { reviewedLastOn } from "../shared/last-reviewed";
import type { LastReviewed, LastReviews } from "../shared/last-reviewed";
import type { ReviewChange } from "../shared/review";
import type { ReviewState } from "./workspace-review";

// The last review on the branch checked out, or while none is, as what's told of the workspace has it,
// once both are known.
export function toldLast(
  told: LastReviews | undefined,
  branch: string | null | undefined,
): LastReviewed | undefined {
  return told === undefined || branch === undefined ? undefined : reviewedLastOn(told, branch);
}

// When a review was last sent to an agent from the workspace with the metadata, in milliseconds since 1970,
// whichever branch was checked out, or 0 before the first.
export function lastSent(metadata: Metadata | undefined): number {
  const { reviewed, reviewedOn = {} } = reviewsIn(metadata);

  return Math.max(
    0,
    ...[reviewed, ...Object.values(reviewedOn)].flatMap((each) =>
      each === undefined || each.of === "threads" ? [] : [each.sent],
    ),
  );
}

// The query of the last review on a branch of a workspace, as TanStack Query takes it.
interface LastReviewQuery {
  queryKey: (string | null)[];
  queryFn: (() => Promise<LastReviewed>) | SkipToken;
  staleTime: number;
}

// The query of the last review on the branch, or while none is checked out, as the host has the
// workspace, asked each time what's told of the workspace turns out to have none: Paseo first tells of
// the workspace as the browser last saved it, which may be from before the review was sent.
export function lastReviewQuery(
  workspace: string,
  branch: string | null,
  told: LastReviewed | undefined,
  refresh: () => Promise<{ metadata?: Metadata | undefined } | null>,
): LastReviewQuery {
  return {
    queryKey: ["last review", workspace, branch],
    queryFn:
      told === "none"
        ? async () => {
            const now = await refresh();

            return reviewedLastOn(reviewsIn(now?.metadata), branch);
          }
        : skipToken,
    staleTime: 0,
  };
}

// What's been asked of the host, as the query has it.
interface Asked {
  data: LastReviewed | undefined;
  error: Error | null;
  isFetching: boolean;
}

// The worktree as the last review was sent of it, or that none was, as what's told of the workspace
// has it, but where that has none, as the host answers, and not known until it does. None where it
// can't be asked.
export function lastReviewOf(
  told: LastReviewed | undefined,
  { data, error, isFetching }: Asked,
): LastReviewed | undefined {
  if (told !== "none") {
    return told;
  }

  if (isFetching) {
    return undefined;
  }

  return error === null ? data : "none";
}

function sentFrom(branch: string, change: ReviewChange): ReviewChange {
  return change.kind === "sent" ? { ...change, branch } : change;
}

// What changes the review, with what's sent said to be from the branch checked out, if one is, which the
// worktree reviewed is kept by.
export function changesOn(
  branch: string | null,
  onChange: ReviewState["onChange"],
): ReviewState["onChange"] {
  if (branch === null) {
    return onChange;
  }

  return (...changes) => {
    onChange(...changes.map((change) => sentFrom(branch, change)));
  };
}

// What has the worktree reviewed that's kept without a branch, if one is, be kept by the one checked out,
// if one is, which it counts for.
export function keptBy(
  told: LastReviews | undefined,
  branch: string | null,
): ReviewChange | undefined {
  return branch === null || told?.reviewed === undefined ? undefined : { kind: "branch", branch };
}
