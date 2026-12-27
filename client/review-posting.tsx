import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useContext } from "react";

import { commentPlacesRpc, postReviewRpc } from "../shared/posting";
import type { CommentPlace, Verdict } from "../shared/posting";
import { reviewBaseOf } from "./branch-review";
import type { Branch } from "./branch-review";
import { whoseOf } from "./destinations";
import type { Whose } from "./destinations";
import type { SendingProps } from "./feedback-sending";
import { lastSent } from "./last-review";
import { finding, postStateOf, unreadState } from "./post-state";
import type { PostState } from "./post-state";
import { attemptId, endPosting, outcomeOf, withTyped } from "./posting";
import type { PostableReview } from "./posting";
import { commentPlacesOf, commentPlacesQuery, placesRead } from "./posting-queries";
import { toldOf } from "./posting-said";
import { PullReadContext } from "./pull-context";
import type { Questions } from "./questions";
import { reviewedOf } from "./reviewed-query";
import { useLatest } from "./web";

// What the review's posted with.
export interface PostingProps extends SendingProps {
  // How the branch changes the files comments are on, as read now, if it is.
  branch: Branch | null | undefined;
  // What asks before the review, or something in it, is deleted.
  questions: Questions;
}

// What posts the review to the branch's pull request.
export interface Posting {
  // Whose that is, if there's one.
  whose: Whose;
  // What of the review can be posted, or what keeps it from being.
  state: PostState;
  // Where each comment goes on the pull request, by its id, as far as it's known.
  places: ReadonlyMap<number, CommentPlace> | undefined;
  onPost: (verdict: Verdict, review: PostableReview) => void;
  // Reads again what keeps it from being posted.
  onRetry: () => void;
}

// Posts the review, as shown, to the pull request, with the verdict, unless it's being sent or posted
// already, and says what came of it, and then reads its threads again, and where the comments left
// go. What's posted no longer pends, by the server, so once it's all posted, the review closes, with
// nothing of it to restore, but where more's been written in its message since. Where it may have been
// posted, none is again until that's settled.
function usePost(
  props: PostingProps,
  whose: Whose,
  onRetry: () => void,
): (verdict: Verdict, review: PostableReview) => Promise<void> {
  const post = useRpc(postReviewRpc);
  const { directory, workspace, hideWhitespace, branch } = props;
  const sent = useWorkspace(workspace, ({ metadata }) => lastSent(metadata));
  const latest = useLatest({ ...props, sent });

  return async (verdict, review) => {
    if (!("read" in whose)) {
      return;
    }

    const { pullRequest, read } = whose;
    const { comments, replies, message } = review;
    const attempt = attemptId();

    await latest.current.attempts.onPosting(attempt, async () => {
      const came = await outcomeOf(async () => {
        const answer = await post({
          directory,
          workspace,
          pullRequest,
          attempt,
          head: read.head,
          base: read.base,
          reviewBase: reviewBaseOf(branch) ?? null,
          hideWhitespace,
          comments,
          replies,
          message,
          verdict,
        });

        return answer;
      });

      const { attempts, onAllSent, sent: sentSince } = latest.current;
      const outcome = withTyped(came, review, latest.current.message);

      const isOver = endPosting(
        outcome,
        { attempt, review },
        {
          onUnsettled: attempts.onUnsettled,
          onPosted: attempts.onPosted,
          onClose: onAllSent,
        },
      );

      onRetry();

      const posted = { pullRequest, verdict, review, into: read.into, isSent: sentSince !== sent };

      return { told: toldOf(outcome, posted), isOver };
    });
  };
}

interface ReviewPostingProps extends PostingProps {
  // What the review's posted from.
  children: (posting: Posting) => ReactNode;
}

// What posts the review to the branch's pull request, once that's been read, and until then, or without
// one, nothing: where its comments go there, by git, read again as the worktree, its commits, the
// threads read or the comments change.
export function ReviewPosting({ children, ...props }: ReviewPostingProps): ReactElement {
  const { directory, hideWhitespace, comments, branch, attempts } = props;
  const pull = useContext(PullReadContext);
  const client = useQueryClient();
  const askPlaces = useRpc(commentPlacesRpc);
  const { pullRequest, read, failure, onRefresh } = pull;
  const whose = whoseOf(pull);
  const base = reviewBaseOf(branch);

  function onRetry(): void {
    void onRefresh();
    void client.invalidateQueries({ queryKey: commentPlacesOf(directory) });
    void client.invalidateQueries({ queryKey: reviewedOf(directory) });
  }

  const post = usePost(props, whose, onRetry);

  const placed = placesRead(
    useQuery(commentPlacesQuery(directory, read, base, hideWhitespace, comments, askPlaces)),
  );

  function stateNow(): PostState {
    if (pullRequest === undefined) {
      return finding;
    }

    return read === undefined
      ? unreadState(pullRequest, failure, attempts)
      : postStateOf({ pullRequest, read, ...attempts, ...placed }, props);
  }

  return (
    <>
      {children({
        whose,
        state: stateNow(),
        places: placed.shown,
        onPost: (verdict, review) => {
          void post(verdict, review);
        },
        onRetry,
      })}
    </>
  );
}
