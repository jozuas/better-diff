import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import type { View } from "react-native";

import { branchReviewRpc } from "../shared/branch-review";
import { diffRpc } from "../shared/diff";
import type { ReviewChange } from "../shared/review";
import { keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import { branchInput } from "./branch-query";
import type { ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import { agentsIn, agentsPage, canSendTo, changesAfter, configOf, feedbackTo } from "./feedback";
import type { Agents, Destination, FeedbackServer } from "./feedback";
import type { AgentChoice, AgentsShown } from "./send-feedback";
import { useLatest } from "./web";

// What the review is sent with.
export interface SendingProps {
  // The worktree's, and its workspace's ID, whose agents the comments are sent to.
  directory: string;
  workspace: string;
  // The comments pending, what they're sent with, and what changes them.
  comments: readonly ReviewComment[];
  message: string;
  onChange: (...changes: ReviewChange[]) => void;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  // Whether it's being sent, and what sends it, unless it's being sent.
  sending: boolean;
  onSending: (send: () => Promise<void>) => Promise<void>;
  // Keeps the review sent, once some of its comments have been, so it can be restored.
  onSent: (sent: SentReview) => void;
  // Closes the review.
  onClose: () => void;
}

// What feedback reaches the daemon with: the host's agents, those active most recently first, what
// an agent's doing, as the daemon has it now, the diffs of the worktree in the directory, with
// every line of their files, as the unchanged lines around the hunks can be commented on, as shown
// with whitespace changes hidden or not, how the branch changes files, read the same way, what keeps
// the worktree as it is, and then as the one reviewed, an agent sent a review, once the turn it's
// taking ends or in it, as the delivery says, and a new agent in the workspace, which starts with it.
function useFeedbackServer({
  directory,
  workspace,
  hideWhitespace,
  given,
}: SendingProps): FeedbackServer {
  const paseo = usePaseo();
  const readDiff = useRpc(diffRpc);
  const readBranch = useRpc(branchReviewRpc);
  const keepWorktree = useRpc(keepWorktreeRpc);
  const keepReviewed = useRpc(keepReviewedRpc);

  return useMemo(
    () => ({
      listAgents: async (cursor) => {
        const page = await paseo.agents.list({
          page: agentsPage(cursor),
          sort: [{ key: "updated_at", direction: "desc" }],
        });

        return page;
      },
      readAgent: async (agent) => {
        const read = await paseo.agents.ref(agent).refresh();

        return read?.agent ?? null;
      },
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
      keepWorktree: async () => {
        const kept = await keepWorktree({ directory });

        return kept;
      },
      keepReviewed: async (tree) => {
        const reviewed = await keepReviewed({ directory, tree });

        return reviewed;
      },
      send: async (agent, prompt, attachments, delivery) => {
        await paseo.agents.ref(agent).send(prompt, { activeTurnBehavior: delivery, attachments });
      },
      start: async (template, prompt, attachments) => {
        await paseo.workspaces
          .ref(workspace)
          .agents.create({ config: configOf(template), prompt, attachments });
      },
    }),
    [
      paseo,
      readDiff,
      readBranch,
      keepWorktree,
      keepReviewed,
      directory,
      workspace,
      hideWhitespace,
      given,
    ],
  );
}

// Sends the review to the agent chosen, with the message, unless it's being sent already, while the
// review says it's being sent, and says what came of it. The comments sent no longer pend, and once
// some are, the message is empty again, unless it's changed since, and the review sent is kept. Once
// they all are, the review closes.
function useSend(review: SendingProps, server: FeedbackServer): (to: Destination) => Promise<void> {
  const toast = useToast();
  const latest = useLatest(review);

  return async (to) => {
    const { comments, message, directory, onChange } = latest.current;

    await latest.current.onSending(async () => {
      const told = await feedbackTo(server, directory, comments, to, message);

      toast.show(told.message, { variant: told.variant });
      onChange(...changesAfter(told, message));

      if (told.sent.length > 0) {
        latest.current.onSent({ comments: told.sent, message });
      }

      if (told.sent.length === comments.length) {
        latest.current.onClose();
      }
    });
  };
}

// The menu of agents Send feedback opens, which lists them again first, so that it says which are at
// work now, unless the review can't be sent.
function useAgentChoice(
  agents: UseQueryResult<Agents>,
  { sending, comments }: SendingProps,
): AgentChoice {
  const button = useRef<View>(null);
  const [shown, setShown] = useState<AgentsShown>();
  const unsendable = sending || comments.length === 0 || !canSendTo(agents.data);

  // Opens the menu above Send feedback, its right edge at the button's, while it has an agent to
  // send to.
  function open(listed: Agents | undefined): void {
    if (canSendTo(listed)) {
      button.current?.measureInWindow((x, y, width) => {
        setShown({ point: { x: x + width, y }, agents: listed, now: Date.now() });
      });
    }
  }

  async function choose(): Promise<void> {
    if (unsendable) {
      return;
    }

    const { data } = await agents.refetch();

    open(data);
  }

  return {
    button,
    shown,
    unsendable,
    choose,
    close: () => {
      setShown(undefined);
    },
  };
}

// The agents the review can be sent to, as listed, if they are, the menu that one's chosen from, and
// what sends the review to the one chosen.
export interface Sending {
  agents: UseQueryResult<Agents>;
  choice: AgentChoice;
  onSend: (to: Destination) => void;
}

interface FeedbackSendingProps extends SendingProps {
  // What sends the review with it.
  children: (sending: Sending) => ReactNode;
}

// What sends the review to an agent, chosen from those in the workspace as they are once the menu
// opens.
export function FeedbackSending({ children, ...review }: FeedbackSendingProps): ReactNode {
  const server = useFeedbackServer(review);

  const agents = useQuery({
    queryKey: ["better-diff agents", review.workspace],
    queryFn: async () => {
      const listed = await agentsIn(server, review.workspace);

      return listed;
    },
  });

  const send = useSend(review, server);
  const choice = useAgentChoice(agents, review);

  return (
    <>
      {children({
        agents,
        choice,
        onSend: (to) => {
          void send(to);
        },
      })}
    </>
  );
}
