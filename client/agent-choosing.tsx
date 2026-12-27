import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useMemo, useState } from "react";
import type { View } from "react-native";

import { menuNow, nothingOffered } from "./agent-items";
import type { AgentsShown } from "./agent-items";
import { agentServer } from "./agent-server";
import { agentsIn, canSendTo } from "./feedback";
import type { Agents, AgentServer } from "./feedback";
import { opening, placeAbove } from "./opening";
import type { Place } from "./opening";

// What opens the menu of agents to send something to, and the menu while it's open.
export interface AgentChoice {
  server: AgentServer;
  // The workspace's, as listed, if they are.
  agents: UseQueryResult<Agents>;
  shown: AgentsShown | undefined;
  // Whether it can't be opened: while what it's for can't be done, or there's no agent to choose.
  unsendable: boolean;
  // Whether it's just closed by itself, as it came to that, until `close` is called.
  isTaken: boolean;
  // Opens it above the button, unless it can't be, or it's closed before the agents are listed.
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

// What the menu opens with: the agents, or why they couldn't be listed, and where it goes, if its button
// shows.
interface Read extends Pick<UseQueryResult<Agents>, "data" | "error"> {
  place: Place | undefined;
}

// The menu of the workspace's agents, which can't be opened while there's none, or nothing can be sent, and
// closes as it comes to that. It lists them again as it's opened, so that it says which are at work now, and
// where there's nothing to choose then, says so instead.
export function AgentChoosing({
  workspace,
  disabled,
  onNothing,
  children,
}: AgentChoosingProps): ReactElement {
  const paseo = usePaseo();
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);
  const [opened, setOpened] = useState<AgentsShown>();
  const { open, giveUp } = useMemo(() => opening(), []);

  const agents = useQuery({
    queryKey: ["better-diff agents", workspace],
    queryFn: async () => {
      const listed = await agentsIn(server, workspace);

      return listed;
    },
  });

  const unsendable = disabled || !canSendTo(agents.data);

  // Lists the agents as they are, and where the menu of them goes, its right edge at the button's.
  async function read(button: RefObject<View | null>): Promise<Read> {
    const { data, error } = await agents.refetch();

    return { data, error, place: await placeAbove(button.current) };
  }

  function show({ data, error, place }: Read): void {
    const nothing = nothingOffered(data, error);

    if (nothing !== undefined) {
      onNothing(nothing);
    } else if (place !== undefined) {
      setOpened({ ...place, agents: data });
    }
  }

  return (
    <>
      {children({
        server,
        agents,
        ...menuNow(opened, unsendable),
        unsendable,
        choose: async (button) => {
          if (!unsendable) {
            await open(async () => {
              const found = await read(button);

              return found;
            }, show);
          }
        },
        close: () => {
          giveUp();
          setOpened(undefined);
        },
      })}
    </>
  );
}
