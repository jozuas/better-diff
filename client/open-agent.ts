import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { createContext } from "react";

import type { AgentSaid } from "./agent-said";
import type { AgentNote, HandedNote } from "./handed";

// Shows an agent's tab, by the agent's ID, in place of the panel's.
export type OpenAgent = (agent: string) => void;

// The panel's, where Paseo gives plugins that, as older versions don't, and none outside it.
export const OpenAgentContext = createContext<OpenAgent | undefined>(undefined);

export function agentOpener(
  navigation: PluginWorkspacePanelProps["navigation"],
): OpenAgent | undefined {
  return (
    navigation &&
    ((agentId) => {
      navigation.openAgent({ agentId });
    })
  );
}

// What the control that opens it is called.
export function openLabel({ title }: Pick<AgentSaid, "title">): string {
  return `Open ${title}`;
}

// What opens the agent, where there's one to open, and Paseo can.
export function opening(
  { openAgent }: { openAgent: OpenAgent | undefined },
  agent: string | undefined,
): (() => void) | undefined {
  return openAgent === undefined || agent === undefined
    ? undefined
    : () => {
        openAgent(agent);
      };
}

// The agent that a thread's key opens, of those the thread says something of: the first that waits for
// permission, or else the one it was last sent to, or where the host no longer has that, another.
export function agentOf(note: HandedNote | undefined): string | undefined {
  const agents: AgentNote[] = note === undefined ? [] : [note, ...note.others];
  const asking = agents.find(({ standing }) => standing === "permission");

  return (asking ?? agents.find(({ agent }) => agent !== undefined))?.agent;
}
