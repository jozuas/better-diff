import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useContext, useMemo } from "react";

import { committedFilesRpc } from "../shared/comparison";
import type { BeingWritten } from "./being-written";
import type { ReviewComment } from "./comments";
import { committedFilesQuery } from "./committed-files";
import type { Compared } from "./compared-model";
import type { Changes, WorktreeGroup } from "./groups";
import { PullReadContext } from "./pull-context";
import type { Opens } from "./review-list";
import { branchBetween, reviewOpens } from "./review-opens";
import type { BranchFiles } from "./review-opens";

// The branch's committed files, of what the tab compares, while there's anything on lines, which may
// be those of one of them: none until they're listed, nor while the head isn't the worktree.
function useBranchFiles(
  directory: string,
  compared: Compared | undefined,
  isNeeded: boolean,
): BranchFiles {
  const listFiles = useRpc(committedFilesRpc);
  const branch = branchBetween(compared);

  const { data, isPending } = useQuery({
    ...committedFilesQuery(directory, branch, listFiles),
    enabled: branch !== undefined && isNeeded,
  });

  const isReading = branch !== undefined && isPending;

  return useMemo(
    () => ({ paths: (data ?? []).map(({ path }) => path), isReading }),
    [data, isReading],
  );
}

export interface ListedFilesProps {
  // The worktree's.
  directory: string;
  // What the tab compares, and the uncommitted changes, once each is read.
  compared: Compared | undefined;
  changes: Pick<Changes, WorktreeGroup> | undefined;
  // Those pending, and what's being written, if anything.
  comments: readonly ReviewComment[];
  writing: BeingWritten | undefined;
  children: (listed: Opens | undefined) => ReactNode;
}

// The files each group lists, as a comment pressed in the review, or a thread, opens one. The branch's
// are read while comments are pending, or one's being written, or a pull request has threads, any of
// which may be on one of them, where the uncommitted changes haven't it.
export function ListedFiles({
  directory,
  compared,
  changes,
  comments,
  writing,
  children,
}: ListedFilesProps): ReactNode {
  const { read } = useContext(PullReadContext);

  const branchFiles = useBranchFiles(
    directory,
    compared,
    [comments.length > 0, writing !== undefined, read !== undefined].includes(true),
  );

  const listed = useMemo(
    () => reviewOpens(compared, changes, branchFiles),
    [compared, changes, branchFiles],
  );

  return <>{children(listed)}</>;
}
