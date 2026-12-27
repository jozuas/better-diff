import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useMemo, useState } from "react";
import type { View } from "react-native";

import { nothingOffered } from "./agent-items";
import type { AgentsShown } from "./agent-items";
import { agentServer } from "./agent-server";
import { agentsIn, canSendTo } from "./feedback";
import type { Agents, AgentServer } from "./feedback";

// What opens the menu of agents to send something to, and the menu while it's open.
export interface AgentChoice {
  server: AgentServer;
  // The workspace's, as listed, if they are.
  agents: UseQueryResult<Agents>;
  shown: AgentsShown | undefined;
  // Whether it can't be opened: while what it's for can't be done, or there's no agent to choose.
  unsendable: boolean;
  // Opens it above the button, unless it can't be.
  choose: (button: RefObject<View | null>) => Promise<void>;
  close: () => void;
}

interface AgentChoosingProps {
  // The workspace's ID, whose agents they are.
  workspace: string;
  // Whether nothing can be sent now, as while something's being sent, or there's nothing to send.
  disabled: boolean;
  // Hears why there's no menu, where it finds no agent as it's opened.
  onNothing: (said: string) => void;
  // What sends to the one chosen.
  children: (choice: AgentChoice) => ReactNode;
}

// The menu of the workspace's agents, which can't be opened while there's none, and lists them again as it's opened, so that it says which are
// at work now, and where there's nothing to choose then, says so instead.
export function AgentChoosing({
  workspace,
  disabled,
  onNothing,
  children,
}: AgentChoosingProps): ReactElement {
  const paseo = usePaseo();
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);
  const [shown, setShown] = useState<AgentsShown>();

  const agents = useQuery({
    queryKey: ["better-diff agents", workspace],
    queryFn: async () => {
      const listed = await agentsIn(server, workspace);

      return listed;
    },
  });

  const unsendable = disabled || !canSendTo(agents.data);

  // Opens the menu above the button, its right edge at the button's, with the agents as they are.
  async function open(button: RefObject<View | null>): Promise<void> {
    const { data, error } = await agents.refetch();
    const nothing = nothingOffered(data, error);

    if (nothing !== undefined) {
      onNothing(nothing);

      return;
    }

    button.current?.measureInWindow((x, y, width) => {
      setShown({ point: { x: x + width, y }, now: Date.now(), agents: data });
    });
  }

  return (
    <>
      {children({
        server,
        agents,
        shown,
        unsendable,
        choose: async (button) => {
          if (!unsendable) {
            await open(button);
          }
        },
        close: () => {
          setShown(undefined);
        },
      })}
    </>
  );
}
