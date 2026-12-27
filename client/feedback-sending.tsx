import { useRpc } from "@getpaseo/plugin/client";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useContext, useMemo, useRef } from "react";
import type { View } from "react-native";

import { branchReviewRpc } from "../shared/branch-review";
import { diffRpc } from "../shared/diff";
import type { Reply } from "../shared/replies";
import type { Addressee, ReviewChange } from "../shared/review";
import { fileVersionsRpc, keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import { finishedOf } from "../shared/unfinished";
import { AgentChoosing } from "./agent-choosing";
import type { AgentChoice } from "./agent-choosing";
import { branchInput } from "./branch-query";
import type { ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import { calledTo, changesAfter, feedbackTo } from "./feedback";
import type { AgentServer, Destination, FeedbackServer } from "./feedback";
import type { Attempts } from "./post-attempts";
import { agentTold } from "./posting-told";
import { SendsThreadsContext } from "./send-context";
import { useLatest } from "./web";
import { worktreeKeeper } from "./worktree-keeper";

// What the review is sent with.
export interface SendingProps {
  // The worktree's, and its workspace's ID, whose agents the comments are sent to.
  directory: string;
  workspace: string;
  // The comments pending, what they're sent with, and what changes them.
  comments: readonly ReviewComment[];
  message: string;
  messageTo: Addressee | undefined;
  // The replies pending to the pull request's threads, which are posted to it with the comments, and
  // not sent to an agent.
  replies: readonly Reply[];
  onChange: (...changes: ReviewChange[]) => void;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  // What sends it, unless it's being sent, or posted, already.
  attempts: Attempts;
  // Keeps the review sent, once some of its comments have been, so it can be restored.
  onSent: (sent: SentReview) => void;
  // Closes the review, as all of it has been sent, or posted.
  onAllSent: () => void;
}

// What feedback reaches the daemon with, besides agents: the diffs of the worktree in the directory,
// with every line of their files, as the unchanged lines around the hunks can be commented on, as
// shown with whitespace changes hidden or not, how the branch changes files, read the same way, and
// what keeps the worktree as it is, and then as the one reviewed.
function useReviewServer({
  directory,
  hideWhitespace,
  given,
}: SendingProps): Omit<FeedbackServer, keyof AgentServer> {
  const readDiff = useRpc(diffRpc);
  const readBranch = useRpc(branchReviewRpc);
  const keepWorktree = useRpc(keepWorktreeRpc);
  const keepReviewed = useRpc(keepReviewedRpc);
  const readVersions = useRpc(fileVersionsRpc);

  return useMemo(
    () => ({
      readDiff: async ({ diff, path }) => {
        const read = await readDiff({
          directory,
          path,
          side: diff,
          expand: true,
          entire: true,
          hideWhitespace,
        });

        return read;
      },
      readBranch: async (paths) => {
        const { branch } = await readBranch(
          branchInput({ directory, hideWhitespace, ...given }, paths),
        );

        return branch;
      },
      ...worktreeKeeper(directory, { keepWorktree, keepReviewed, readVersions }),
    }),
    [
      readDiff,
      readBranch,
      keepWorktree,
      keepReviewed,
      readVersions,
      directory,
      hideWhitespace,
      given,
    ],
  );
}

// Sends the review to the agent chosen, with the message, unless it's being sent already, while the
// review says it's being sent, and says what came of it. The comments sent no longer pend, and once
// some are, the message is empty again, unless it's changed since, and the review sent is kept. Once
// all those finished are, the review closes.
function useSend(review: SendingProps): (agents: AgentServer, to: Destination) => Promise<void> {
  const server = useReviewServer(review);
  const { startsAnew: starts, onReviewed } = useContext(SendsThreadsContext);
  const latest = useLatest({ ...review, starts, onReviewed });

  return async (agents, to) => {
    const { message, messageTo, directory, onChange, starts: isAnew } = latest.current;
    const comments = finishedOf(latest.current.comments);

    await latest.current.attempts.onSending(async () => {
      const told = await feedbackTo({ ...agents, ...server }, directory, comments, to, {
        message,
        starts: isAnew,
      });

      onChange(...changesAfter(told, message));

      if (told.handing !== undefined) {
        latest.current.onSent({ to: calledTo(to), comments: told.sent, message, messageTo });
        latest.current.onReviewed(told.sent, told.handing);
      }

      const isAll = told.sent.length === comments.length;

      if (isAll) {
        latest.current.onAllSent();
      }

      return { told: agentTold(told), isOver: isAll };
    });
  };
}

// The menu of agents that one's chosen from, and what sends the review to the one chosen.
export interface Sending {
  choice: AgentChoice;
  // The button that opens the menu, and what does as it does.
  button: RefObject<View | null>;
  onChoose: () => void;
  onSend: (to: Destination) => void;
}

interface FeedbackSendingProps extends SendingProps {
  // What sends the review with it.
  children: (sending: Sending) => ReactNode;
}

// What sends the review to an agent, chosen from those in the workspace as they are once the menu
// opens, while a comment that's finished is pending.
export function FeedbackSending({ children, ...review }: FeedbackSendingProps): ReactElement {
  const { workspace, comments, attempts } = review;
  const send = useSend(review);
  const button = useRef<View>(null);

  return (
    <AgentChoosing
      workspace={workspace}
      disabled={attempts.sending || finishedOf(comments).length === 0}
      onNothing={(said) => {
        attempts.tell(agentTold({ message: said, variant: "warning" }));
      }}
    >
      {(choice) => (
        <>
          {children({
            choice,
            button,
            onChoose: () => {
              void choice.choose(button);
            },
            onSend: (to) => {
              if (!choice.unsendable) {
                void send(choice.server, to);
              }
            },
          })}
        </>
      )}
    </AgentChoosing>
  );
}
