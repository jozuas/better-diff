import { agentSections, agentsNotice, agentState, canSendTo, newAgentLabel } from "./feedback";
import type { Agents, Destination } from "./feedback";
import type { MenuItem, Point } from "./menu";

// What's said in place of the menu, once the agents are listed for it, or couldn't be, while there's none
// to choose.
export function nothingOffered(
  agents: Agents | undefined,
  error: Error | null,
): string | undefined {
  return canSendTo(agents) ? undefined : agentsNotice({ pending: false, error, agents });
}

// Why the review can't be sent to an agent, while it has comments to send one, once the workspace's have
// been asked for: nothing where it can be.
export function unsendableSaid(
  { isPending, error, data }: { isPending: boolean; error: Error | null; data: Agents | undefined },
  hasComments: boolean,
): string | undefined {
  return hasComments && !isPending ? nothingOffered(data, error) : undefined;
}

// A menu of agents, while it's open: where it goes, the agents it lists, as they were when it opened,
// and when that was, in milliseconds since 1970.
export interface AgentsShown {
  agents: Agents | undefined;
  point: Point;
  now: number;
}

// The menu that was opened, unless what it's for can't be done any more, which closes it, and whether that
// just did.
export function menuNow(
  opened: AgentsShown | undefined,
  unsendable: boolean,
): { shown: AgentsShown | undefined; isTaken: boolean } {
  return unsendable
    ? { shown: undefined, isTaken: opened !== undefined }
    : { shown: opened, isTaken: false };
}

// The items of the menu, in sections, of the agents something can be sent to, to choose one from:
// those not at work, then those at work, and those it can't be sent to, disabled, each by what it's
// called, and what it's doing, or how long ago it was last active, as of when the menu opened. Last,
// a new agent, where one can be started, with its provider and model.
export function agentItems(
  { agents, now }: Pick<AgentsShown, "agents" | "now">,
  onChoose: (to: Destination) => void,
): MenuItem[][] {
  if (agents === undefined) {
    return [];
  }

  const { recipients, template } = agents;

  const listed = agentSections(recipients).map((section) =>
    section.map((agent) => ({
      label: agent.label,
      detail: agentState(agent, now),
      icon: "Bot",
      onPress: () => {
        onChoose({ agent });
      },
      disabled: agent.state === "unavailable",
    })),
  );

  if (template === undefined) {
    return listed;
  }

  const started = {
    label: "New agent",
    detail: newAgentLabel(template),
    icon: "Plus",
    onPress: () => {
      onChoose({ template });
    },
    disabled: false,
  };

  return [...listed, [started]];
}
