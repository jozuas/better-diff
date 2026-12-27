import type { PluginTab } from "@getpaseo/plugin/client";
import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo } from "react";

import { isUnreadable, reviewsIn, sameReviews, toldIn } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { reviewChangeRpc } from "../shared/review";
import type { Review, ReviewChange } from "../shared/review";
import { KeptWrites } from "./kept-writes";
import { lateSaid } from "./late";
import { leftWrites } from "./left-writes";
import { useLatest } from "./web";
import { pageStorage } from "./window-events";
import { reviewingThrough } from "./workspace-review";
import type { ReviewKept, Reviewing } from "./workspace-review";
import type { Heard } from "./writing";

interface KeptReviewProps {
  workspace: string;
  tab: PluginTab;
  // What shows the review.
  children: (review: ReviewKept) => ReactNode;
}

// What a review that keeps none of them has.
const none: Pick<ReviewKept, "messageTo" | "seen" | "aside" | "late"> = {
  messageTo: undefined,
  seen: [],
  aside: [],
  late: [],
};

const notSaved = "The review isn't saved on the workspace yet. Better Diff will keep trying.";

const unreadable =
  "Another version of Better Diff saved this workspace's review, which this one can't read. Reload Paseo or update Better Diff to see it. Until then, comments made here may not be saved.";

interface ReviewShownProps extends Pick<KeptReviewProps, "children"> {
  shown: Review;
  reviewed: ReviewKept["reviewed"];
  onChange: Reviewing["change"];
}

// Shows the review, the same until it's another, and what changes it the same whatever it says, so that
// what shows its comments isn't rendered again for what changes nothing of them.
function ReviewShown({ shown, reviewed, onChange, children }: ReviewShownProps): ReactNode {
  const change = useCallback<ReviewKept["onChange"]>(
    (...changes) => {
      void onChange(...changes);
    },
    [onChange],
  );

  const state = useMemo(
    (): ReviewKept => ({ ...none, ...shown, reviewed, onChange: change }),
    [shown, reviewed, change],
  );

  return <>{children(state)}</>;
}

// The review comments pending on the workspace, the message they're to be sent with, and the files
// marked as reviewed, with what changes them, as the plugin's server keeps them on the workspace,
// so that they stay once the tab closes or Paseo reloads, and show in its other tabs, and on the
// host's other clients, as Paseo tells each of them of the workspace's metadata.
export function KeptReview({ workspace, tab, children }: KeptReviewProps): ReactNode {
  const toast = useToast();
  const change = useRpc(reviewChangeRpc);

  const latest = useLatest({
    change,
    failed: () => {
      toast.error(notSaved);
    },
    heard: (heard: Heard<Review, ReviewChange>) => {
      for (const { said, options } of lateSaid(heard)) {
        toast.show(said, options);
      }
    },
    tab,
  });

  const review = useMemo(
    () => reviewingThrough(workspace, latest, leftWrites(workspace, pageStorage)),
    [workspace, latest],
  );

  const onTold = useCallback(
    (metadata: Metadata) => {
      review.told(toldIn(metadata, review.writer));
    },
    [review],
  );

  const reviewed =
    useWorkspace(workspace, (each) => reviewsIn(each.metadata), sameReviews) ?? undefined;

  // A tab showed unsaved work while it kept comments, before reviews were kept on the workspace,
  // and Paseo goes on showing it, though Better Diff is updated, until it's told it has none.
  useEffect(() => {
    latest.current.tab.setModified(false);
  }, [latest]);

  return (
    <KeptWrites
      workspace={workspace}
      writing={review}
      onTold={onTold}
      isUnreadable={isUnreadable}
      unreadable={unreadable}
    >
      {(shown) => (
        <ReviewShown shown={shown} reviewed={reviewed} onChange={review.change}>
          {children}
        </ReviewShown>
      )}
    </KeptWrites>
  );
}
