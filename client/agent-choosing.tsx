import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode, RefObject } from "react";
import { useMemo, useRef, useState } from "react";
import type { View } from "react-native";

import { offersNothing } from "./agent-items";
import type { AgentsShown } from "./agent-items";
import { agentsIn, agentsPage, configOf } from "./feedback";
import type { Agents, AgentServer } from "./feedback";

// What opens the menu of agents to send something to, and the menu while it's open.
export interface AgentChoice {
  server: AgentServer;
  // The workspace's, as listed, if they are.
  agents: UseQueryResult<Agents>;
  // The button that opens the menu, above which it opens.
  button: RefObject<View | null>;
  shown: AgentsShown | undefined;
  // Whether it can't be opened: while what it's for can't be done, or there's nothing to choose.
  unsendable: boolean;
  // Opens it, unless it can't be.
  choose: () => Promise<void>;
  close: () => void;
}

// What reaches agents through the daemon: the host's, those active most recently first, what one's
// doing, as the daemon has it now, one sent a message, once the turn it's taking ends or in it, as
// the delivery says, and a new one in the workspace, which starts with it.
function useAgentServer(workspace: string): AgentServer {
  const paseo = usePaseo();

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
      send: async (agent, prompt, attachments, delivery) => {
        await paseo.agents.ref(agent).send(prompt, { activeTurnBehavior: delivery, attachments });
      },
      start: async (template, prompt, attachments) => {
        await paseo.workspaces
          .ref(workspace)
          .agents.create({ config: configOf(template), prompt, attachments });
      },
    }),
    [paseo, workspace],
  );
}

interface AgentChoosingProps {
  // The workspace's ID, whose agents they are.
  workspace: string;
  // Whether there's something to send them, and something else to choose.
  sendable: boolean;
  others: boolean;
  // Whether nothing can be chosen now, as while something's being sent.
  disabled: boolean;
  // What sends to the one chosen.
  children: (choice: AgentChoice) => ReactNode;
}

// The menu of the workspace's agents its button opens, which lists them again first, so that it says
// which are at work now.
export function AgentChoosing({
  workspace,
  sendable,
  others,
  disabled,
  children,
}: AgentChoosingProps): ReactNode {
  const server = useAgentServer(workspace);
  const button = useRef<View>(null);
  const [shown, setShown] = useState<AgentsShown>();

  const agents = useQuery({
    queryKey: ["better-diff agents", workspace],
    queryFn: async () => {
      const listed = await agentsIn(server, workspace);

      return listed;
    },
  });

  const offered = { agents: sendable ? agents.data : undefined, others };
  const unsendable = disabled || offersNothing(offered);

  // Opens the menu above its button, its right edge at the button's, with the agents as they are.
  async function choose(): Promise<void> {
    const { data } = await agents.refetch();
    const listed = { agents: sendable ? data : undefined, others };

    button.current?.measureInWindow((x, y, width) => {
      setShown({ point: { x: x + width, y }, now: Date.now(), ...listed });
    });
  }

  return (
    <>
      {children({
        server,
        agents,
        button,
        shown,
        unsendable,
        choose: async () => {
          if (!unsendable) {
            await choose();
          }
        },
        close: () => {
          setShown(undefined);
        },
      })}
    </>
  );
}
