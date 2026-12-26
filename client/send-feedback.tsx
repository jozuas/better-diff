import type { PluginTheme } from "@getpaseo/plugin";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement, RefObject } from "react";
import { useContext, useMemo } from "react";
import { Text } from "react-native";
import type { View } from "react-native";

import { agentSections, agentState, agentsNotice, canSendTo, newAgentLabel } from "./feedback";
import type { Agents, Destination } from "./feedback";
import { FontSizesContext } from "./fonts";
import { menuEndingAt } from "./menu";
import type { Point } from "./menu";
import { Menu } from "./popup";
import { sendLabel } from "./review-text";
import { TextButton } from "./text-button";

interface AgentsNoticeProps {
  agents: UseQueryResult<Agents>;
  theme: PluginTheme;
}

// Why the review can't be sent to an agent, while there's none to send it to.
function AgentsNotice({ agents, theme }: AgentsNoticeProps): ReactElement | null {
  const fonts = useContext(FontSizesContext);

  const style = useMemo(
    () => ({ flexShrink: 1, fontSize: fonts.small, color: theme.colors.foregroundMuted }),
    [theme, fonts],
  );

  return canSendTo(agents.data) ? null : (
    <Text style={style}>
      {agentsNotice({ pending: agents.isPending, error: agents.error, agents: agents.data })}
    </Text>
  );
}

interface AgentMenuProps {
  // The top right corner of the button it's opened from, above which it goes.
  point: Point;
  agents: Agents;
  // When it opened, in milliseconds since 1970.
  now: number;
  onChoose: (to: Destination) => void;
  onClose: () => void;
  theme: PluginTheme;
}

// The agents the review can be sent to, to choose one from: those not at work, then those at work,
// and those it can't be sent to, disabled, each by what it's called, cut short where it's long, and
// what it's doing, or how long ago it was last active, as of when the menu opened. Last, a new agent,
// where one can be started, with its provider and model.
function AgentMenu({
  point,
  agents: { recipients, template },
  now,
  onChoose,
  onClose,
  theme,
}: AgentMenuProps): ReactElement {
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

  const started =
    template === undefined
      ? []
      : [
          {
            label: "New agent",
            detail: newAgentLabel(template),
            icon: "Plus",
            onPress: () => {
              onChoose({ template });
            },
            disabled: false,
          },
        ];

  return (
    <Menu
      label="Choose an agent"
      point={point}
      place={menuEndingAt}
      maxWidth={400}
      sections={[...listed, started]}
      onClose={onClose}
      theme={theme}
    />
  );
}

// The menu of agents to send the review to, while it's open: where it goes, the agents it lists, as
// they were when it opened, and when that was, in milliseconds since 1970.
export interface AgentsShown {
  point: Point;
  agents: Agents;
  now: number;
}

// What opens the menu of agents to send the review to, and the menu while it's open.
export interface AgentChoice {
  // Send feedback, above which the menu opens.
  button: RefObject<View | null>;
  shown: AgentsShown | undefined;
  // Whether the review can't be sent: while it's being sent, or there's no agent to send it to.
  unsendable: boolean;
  // Opens the menu, unless the review can't be sent.
  choose: () => Promise<void>;
  close: () => void;
}

interface SendFeedbackProps {
  agents: UseQueryResult<Agents>;
  choice: AgentChoice;
  sending: boolean;
  onSend: (to: Destination) => void;
  theme: PluginTheme;
}

// Why the review can't be sent to an agent, while there's none to send it to, and Send feedback,
// which asks which agent to send it to, or whether to start a new one.
export function SendFeedback({
  agents,
  choice,
  sending,
  onSend,
  theme,
}: SendFeedbackProps): ReactElement {
  return (
    <>
      <AgentsNotice agents={agents} theme={theme} />
      <TextButton
        buttonRef={choice.button}
        label={sendLabel(sending)}
        accessibilityLabel={sendLabel(sending)}
        look="primary"
        disabled={choice.unsendable}
        onPress={() => {
          void choice.choose();
        }}
        theme={theme}
      />
      {choice.shown === undefined ? null : (
        <AgentMenu
          point={choice.shown.point}
          agents={choice.shown.agents}
          now={choice.shown.now}
          onChoose={onSend}
          onClose={choice.close}
          theme={theme}
        />
      )}
    </>
  );
}
