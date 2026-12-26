import type { PluginTab } from "@getpaseo/plugin/client";
import { usePaseo, useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { isUnreadable, reviewedIn, sameReviewed, toldIn } from "../shared/kept-review";
import { reviewChangeRpc } from "../shared/review";
import { lastReviewOf, lastReviewQuery } from "./last-review";
import { leftWrites } from "./left-writes";
import { useLatest } from "./web";
import { pageStorage, usePageHide } from "./window-events";
import { reviewingThrough } from "./workspace-review";
import type { ReviewState } from "./workspace-review";

interface KeptReviewProps {
  workspace: string;
  tab: PluginTab;
  // What shows the review.
  children: (review: ReviewState) => ReactNode;
}

const notSaved = "The review isn't saved on the workspace yet. Better Diff will keep trying.";

const unreadable =
  "Another version of Better Diff saved this workspace's review, which this one can't read. Reload Paseo or update Better Diff to see it. Until then, comments made here may not be saved.";

// The review comments pending on the workspace, the message they're to be sent with, and the files
// marked as reviewed, with what changes them, as the plugin's server keeps them on the workspace,
// so that they stay once the tab closes or Paseo reloads, and show in its other tabs, and on the
// host's other clients, as Paseo tells each of them of the workspace's metadata.
export function KeptReview({ workspace, tab, children }: KeptReviewProps): ReactNode {
  const toast = useToast();
  const paseo = usePaseo();
  const change = useRpc(reviewChangeRpc);

  const latest = useLatest({
    change,
    failed: () => {
      toast.error(notSaved);
    },
    unreadable: () => {
      toast.error(unreadable);
    },
    tab,
  });

  const review = useMemo(
    () => reviewingThrough(workspace, latest, leftWrites(workspace, pageStorage)),
    [workspace, latest],
  );

  const shown = useSyncExternalStore(review.subscribe, review.value);
  const metadata = useWorkspace(workspace, (each) => each.metadata);

  const told =
    useWorkspace(workspace, (each) => reviewedIn(each.metadata), sameReviewed) ?? undefined;

  const asked = useQuery(
    lastReviewQuery(workspace, told, async () => {
      const now = await paseo.workspaces.ref(workspace).refresh();

      return now;
    }),
  );

  const reviewed = lastReviewOf(told, asked);

  useEffect(() => {
    if (metadata !== null) {
      review.told(toldIn(metadata, review.writer));
    }
  }, [metadata, review]);

  const cannotRead = useWorkspace(workspace, (each) => isUnreadable(each.metadata)) ?? false;

  useEffect(() => {
    if (cannotRead) {
      latest.current.unreadable();
    }
  }, [cannotRead, latest]);

  useEffect(() => {
    review.resend();
  }, [review]);

  usePageHide(review.leave);

  // The same until the review is another, so that what shows the review's comments isn't rendered
  // again for what changes nothing of them.
  const state = useMemo(
    (): ReviewState => ({
      comments: shown.comments,
      message: shown.message,
      reviewed,
      marks: shown.marks,
      onChange: (...changes) => {
        void review.change(...changes);
      },
    }),
    [shown, reviewed, review],
  );

  // A tab showed unsaved work while it kept comments, before reviews were kept on the workspace,
  // and Paseo goes on showing it, though Better Diff is updated, until it's told it has none.
  useEffect(() => {
    latest.current.tab.setModified(false);
  }, [latest]);

  return <>{children(state)}</>;
}
