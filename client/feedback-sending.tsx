import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { View } from "react-native";

import { branchReviewRpc } from "../shared/branch-review";
import { diffRpc } from "../shared/diff";
import type { Reply } from "../shared/replies";
import type { Addressee, ReviewChange } from "../shared/review";
import { fileVersionsRpc, keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import { finishedOf } from "../shared/unfinished";
import { AgentChoosing } from "./agent-choosing";
import type { AgentChoice } from "./agent-choosing";
import { agentServer } from "./agent-server";
import { branchInput } from "./branch-query";
import type { ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import { takenFrom, whoseOf } from "./destinations";
import { calledTo, changesAfter, feedbackTo } from "./feedback";
import type { AgentServer, Destination, FeedbackServer } from "./feedback";
import { focusAround, focusedRect, useFocusReturn } from "./focus-return";
import { commentGoing, reviewGoing, sentOf } from "./going";
import type { Going } from "./going";
import type { Rect } from "./menu";
import type { Attempts } from "./post-attempts";
import { agentTold } from "./posting-told";
import { PullReadContext } from "./pull-context";
import type { ReviewKeys } from "./review-keys";
import { askedOf } from "./review-prompt";
import { cornerOf } from "./send-choice";
import { SendsThreadsContext } from "./send-context";
import { SendMenu } from "./send-menu";
import { SinceReadContext } from "./since-review";
import { whereSaid } from "./thread-listing";
import { startsWith } from "./thread-sending";
import { rectOf, useLatest } from "./web";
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

// What anything of it is sent with, whether or not that's all.
type Sent = Omit<SendingProps, "onAllSent">;

// What feedback reaches the daemon with, besides agents: the diffs of the worktree in the directory,
// with every line of their files, as the unchanged lines around the hunks can be commented on, as
// shown with whitespace changes hidden or not, how the branch changes files, read the same way, and
// what keeps the worktree as it is, and then as the one reviewed.
function useReviewServer({
  directory,
  hideWhitespace,
  given,
}: Sent): Omit<FeedbackServer, keyof AgentServer> {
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

// Sends the review, or a comment of it, to the agent chosen, with what goes with it, unless it's being
// sent already, while the review says it's being sent, and says what came of it. The comments sent no
// longer pend, and once some are, the message that went with them is empty again, unless it's changed
// since, and what was sent is kept. Calls `onAllSent` once all of it is.
function useSend(
  review: Sent,
): (agents: AgentServer, to: Destination, going: Going, onAllSent: () => void) => Promise<void> {
  const server = useReviewServer(review);
  const { startsAnew: starts, onReviewed } = useContext(SendsThreadsContext);
  const whose = whoseOf(useContext(PullReadContext));
  const since = useContext(SinceReadContext);
  const latest = useLatest({ ...review, whose, starts, onReviewed, since });

  return async (agents, to, going, onAllSent) => {
    const { directory, onChange, starts: isAnew, since: read } = latest.current;
    const { comments, message, what } = going;

    await latest.current.attempts.onSending(async () => {
      const told = await feedbackTo({ ...agents, ...server }, directory, comments, to, {
        prompt: askedOf(going, latest.current.whose),
        starts: startsWith(isAnew, { isAlone: what === "comment", since: read }),
        what,
      });

      onChange(...changesAfter(told, message));

      if (told.handing !== undefined) {
        latest.current.onSent(sentOf(going, calledTo(to), told.sent));
        latest.current.onReviewed(told.sent, told.handing);
      }

      const isAll = told.sent.length === comments.length;

      if (isAll) {
        onAllSent();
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
export function FeedbackSending({
  onAllSent,
  children,
  ...review
}: FeedbackSendingProps): ReactElement {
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
                void send(choice.server, to, reviewGoing(review), onAllSent);
              }
            },
          })}
        </>
      )}
    </AgentChoosing>
  );
}

interface CommentSendingProps extends Sent {
  // All the comments pending, in the review or not.
  pending: readonly ReviewComment[];
  // What its key and its button ask with, and the panel's ID.
  keys: Pick<ReviewKeys, "addCommentSending">;
  panel: string;
  theme: PluginTheme;
}

// The comment that an agent's to be chosen for, by its ID, since when, in milliseconds since 1970, and
// where on the page it is.
interface Asked {
  id: number;
  at: number;
  of: Rect;
}

// The comment that an agent's to be chosen for, while it's pending, asked for with its key or its
// button, unless anything's being sent or posted, and the notes to agents, by the IDs of the comments.
function useAskedComment({ keys, panel, pending, attempts }: CommentSendingProps) {
  const [asked, setAsked] = useState<Asked>();
  const [notes, setNotes] = useState<ReadonlyMap<number, string>>(new Map());
  const comment = pending.find(({ id }) => id === asked?.id);
  const { keep } = useFocusReturn(comment !== undefined, panel);

  const latest = useLatest((id: number) => {
    if (!attempts.sending) {
      focusAround();
      keep();
      setAsked({ id, at: Date.now(), of: focusedRect() ?? cornerOf(rectOf(panel)) });
    }
  });

  useLayoutEffect(
    () =>
      keys.addCommentSending((id) => {
        latest.current(id);
      }),
    [keys, latest],
  );

  return {
    asked,
    comment,
    noteOn: (id: number) => notes.get(id) ?? "",
    onNote: (id: number, note: string) => {
      setNotes((before) => new Map([...before, [id, note]]));
    },
    onClose: () => {
      setAsked(undefined);
    },
  };
}

// Asks which agent to send a comment that's pending to, by itself, beside it, with a note to the agent,
// which stays as it's written until the comment's sent, though the menu's closed. The rest of the review
// stays pending.
export function CommentSending(props: CommentSendingProps): ReactElement | null {
  const { workspace, theme } = props;
  const paseo = usePaseo();
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);
  const send = useSend(props);
  const pull = useContext(PullReadContext);
  const { asked, comment, noteOn, onNote, onClose } = useAskedComment(props);

  if (asked === undefined || comment === undefined) {
    return null;
  }

  const { id } = comment;
  const note = noteOn(id);

  return (
    <SendMenu
      what={whereSaid({ target: comment, path: comment.path })}
      goesOn={undefined}
      leaves={takenFrom(comment, pull)}
      of={asked.of}
      at={asked.at}
      server={server}
      workspace={workspace}
      note={note}
      onNote={(text) => {
        onNote(id, text);
      }}
      onSend={(to) => {
        onClose();
        void send(server, to, commentGoing(comment, note), () => {
          onNote(id, "");
        });
      }}
      onClose={onClose}
      theme={theme}
    />
  );
}
