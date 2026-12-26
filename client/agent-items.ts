import { agentSections, agentState, canSendTo, newAgentLabel } from "./feedback";
import type { Agents, Destination } from "./feedback";
import type { MenuItem, Point } from "./menu";

// What a menu of agents has to choose from: the agents something can be sent to, where there's
// something to send them, and whether it has something else.
interface Offered {
  agents: Agents | undefined;
  others: boolean;
}

// Whether the menu has nothing to choose from.
export function offersNothing({ agents, others }: Offered): boolean {
  return !others && !canSendTo(agents);
}

// A menu of agents, while it's open: where it goes, the agents it lists, as they were when it opened,
// and when that was, in milliseconds since 1970.
export interface AgentsShown extends Offered {
  point: Point;
  now: number;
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
