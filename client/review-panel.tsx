import type { RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";

import type { diffRpc } from "../shared/diff";
import type { Reply } from "../shared/replies";
import type { Branch } from "./branch-review";
import type { ReviewComment } from "./comments";
import { FeedbackSending } from "./feedback-sending";
import { LeftBehindContext } from "./left-behind";
import type { CommentedFile } from "./numbering";
import { PullThreadsContext } from "./pull-context";
import { ReviewAsking } from "./review-asking";
import { ReviewDialog } from "./review-dialog";
import type { ReviewDialogProps } from "./review-dialog";
import { reviewList } from "./review-list";
import { reviewListing } from "./review-listing";
import type { ReviewListing } from "./review-listing";
import { ReviewPosting } from "./review-posting";
import { unsavedComment, unsavedReply } from "./unsaved";
import type { Unsaved } from "./unsaved";

// What of the review it lists.
interface Reviewed {
  comments: readonly ReviewComment[];
  replies: readonly Reply[];
  // Both diffs of each file comments are on, as read now, if they are, and how the branch changes those.
  diffOf: (file: CommentedFile) => RpcOutput<typeof diffRpc> | undefined;
  branch: Branch | null | undefined;
}

type GivenProps = Omit<ReviewDialogProps, "listing" | "sent" | "posting" | "view" | "asking">;

export interface ReviewPanelProps extends GivenProps, Reviewed {
  // What's being written that isn't saved, if anything.
  unsaved: () => Unsaved | undefined;
  // How many files' changes aren't committed.
  uncommitted: number;
}

// What the review lists, with what's being written that isn't saved, if anything.
function useReviewListing(
  { comments, replies, diffOf, branch }: Reviewed,
  unsaved: Unsaved | undefined,
): ReviewListing {
  const threads = useContext(PullThreadsContext)?.listed;
  const { groups } = useContext(LeftBehindContext);

  const files = useMemo(
    () => reviewList([...unsavedComment(unsaved), ...comments], diffOf, branch),
    [comments, unsaved, diffOf, branch],
  );

  return useMemo(
    () => reviewListing(files, [...unsavedReply(unsaved), ...replies], threads ?? [], groups),
    [files, replies, unsaved, threads, groups],
  );
}

// The review of what's pending, over the page above the button it's opened from, until it's closed, with
// Escape or a click outside it, or once it's sent, posted or discarded: its message, the verdict it's
// posted with to a pull request of someone else's, the comments under their files, each of which shows
// it in its file's diff, the replies under theirs, and what was written for other pull requests, and what posts it to the branch's pull request,
// sends it to an agent chosen from those in the workspace as they are then, or discards it.
export function ReviewPanel({ unsaved: unsavedNow, ...props }: ReviewPanelProps): ReactElement {
  const unsaved = useMemo(() => unsavedNow(), [unsavedNow]);
  const listing = useReviewListing(props, unsaved);

  return (
    <ReviewPosting {...props}>
      {(posting) => (
        <FeedbackSending {...props}>
          {(sent) => (
            <ReviewAsking {...props} posting={posting} unsaved={unsaved}>
              {(view, asking) => (
                <ReviewDialog
                  {...props}
                  sent={sent}
                  posting={posting}
                  listing={listing}
                  view={view}
                  asking={asking}
                />
              )}
            </ReviewAsking>
          )}
        </FeedbackSending>
      )}
    </ReviewPosting>
  );
}
