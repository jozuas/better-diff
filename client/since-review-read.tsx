import { useRpc } from "@getpaseo/plugin/client";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useMemo } from "react";

import { committedFilesRpc } from "../shared/comparison";
import type { LastReviewed } from "../shared/kept-review";
import { worktreeSinceRpc } from "../shared/snapshots";
import { betweenReviews, committedFilesQuery } from "./committed-files";
import { sinceReviewRead, sinceReviewRow, treeReviewed } from "./since-review";
import type { SinceReviewRead, SinceReviewState } from "./since-review";

interface ReadSinceReviewProps {
  directory: string;
  // The worktree as the last review was sent of it, or that there's none, once it's known.
  reviewed: LastReviewed | undefined;
  // Whether the worktree's changes are listed, before which what's read since could be out of date
  // without the panel being told.
  listed: boolean;
  children: (since: SinceReviewState) => ReactElement;
}

// The changes since the last review, of the tree of the worktree as it is now.
function useRead({
  directory,
  reviewed,
  listed,
}: Omit<ReadSinceReviewProps, "children">): SinceReviewRead {
  const readNow = useRpc(worktreeSinceRpc);
  const kept = treeReviewed(reviewed);

  const { data, error } = useQuery({
    queryKey: [directory, "worktree since", kept],
    queryFn:
      kept === undefined
        ? skipToken
        : async () => {
            const since = await readNow({ directory, kept });

            return since.now;
          },
    enabled: listed,
  });

  return useMemo(() => sinceReviewRead(reviewed, data, error), [reviewed, data, error]);
}

// The changes since the last review, read again whenever the worktree changes, for what's rendered
// with them.
export function ReadSinceReview({ children, ...since }: ReadSinceReviewProps): ReactElement {
  const listFiles = useRpc(committedFilesRpc);
  const read = useRead(since);
  const between = betweenReviews(read.data);

  const files = useQuery({
    ...committedFilesQuery(since.directory, between, listFiles),
    enabled: between !== undefined,
  });

  const row = useMemo(() => sinceReviewRow(read.data, files.data), [read.data, files.data]);

  return <>{children({ read, row })}</>;
}
