import type { RpcOutput } from "@getpaseo/plugin";
import { useContext, useMemo } from "react";

import type { diffRpc } from "../shared/diff";
import type { Reply } from "../shared/replies";
import type { Branch } from "./branch-review";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";
import { PullThreadsContext } from "./pull-context";
import { reviewList } from "./review-list";
import { reviewListing } from "./review-listing";
import type { ReviewListing } from "./review-listing";
import { unsavedComment, unsavedReply } from "./unsaved";
import type { Unsaved } from "./unsaved";

// What of the review it lists.
export interface Reviewed {
  comments: readonly ReviewComment[];
  replies: readonly Reply[];
  // Both diffs of each file comments are on, as read now, if they are, and how the branch changes those.
  diffOf: (file: CommentedFile) => RpcOutput<typeof diffRpc> | undefined;
  branch: Branch | null | undefined;
}

// What the review lists, with what's being written that isn't saved, if anything.
export function useReviewListing(
  { comments, replies, diffOf, branch }: Reviewed,
  unsaved: Unsaved | undefined,
): ReviewListing {
  const threads = useContext(PullThreadsContext)?.listed;

  const files = useMemo(
    () => reviewList([...unsavedComment(unsaved), ...comments], diffOf, branch),
    [comments, unsaved, diffOf, branch],
  );

  return useMemo(
    () => reviewListing(files, [...unsavedReply(unsaved), ...replies], threads ?? []),
    [files, replies, unsaved, threads],
  );
}
