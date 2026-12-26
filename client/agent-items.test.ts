import { expect, test, vi } from "vitest";

import { agentItems, offersNothing } from "./agent-items";
import type { Agents, Destination } from "./feedback";

const now = Date.UTC(2026, 0, 1, 12);

const recipients: Agents["recipients"] = [
  { id: "a1", label: "Busy", state: "working", active: now },
  { id: "a2", label: "Reviewer", state: "idle", active: now - 60_000 },
  { id: "a3", label: "Gone", state: "unavailable", active: now },
];

const template = { provider: "claude", model: "opus", mode: "plan", thinking: "high" };

test("a menu of agents has nothing to choose where there's none to send to, unless it has something else", () => {
  const { agents: unread } = { agents: undefined };
  const none = { recipients: [], template: undefined };

  expect(offersNothing({ agents: { recipients, template: undefined }, others: false })).toBe(false);
  expect(offersNothing({ agents: { recipients: [], template }, others: false })).toBe(false);
  expect(offersNothing({ agents: none, others: false })).toBe(true);
  expect(offersNothing({ agents: unread, others: false })).toBe(true);
  expect(offersNothing({ agents: none, others: true })).toBe(false);
});

test("a menu of agents that aren't listed has none", () => {
  const { agents } = { agents: undefined };

  expect(agentItems({ agents, now }, () => {})).toStrictEqual([]);
});

test("a menu of agents lists those not at work, those at work, and those it can't be sent to, disabled, and last a new one, each with what it's doing", () => {
  const { template: none } = { template: undefined };
  const agents = { recipients, template };

  const sections = agentItems({ agents, now }, () => {}).map((section) =>
    section.map(({ label, detail, icon, disabled }) => [label, detail, icon, disabled]),
  );

  expect(sections).toStrictEqual([
    [["Reviewer", "1m ago", "Bot", false]],
    [["Busy", "Working", "Bot", false]],
    [["Gone", "Unavailable", "Bot", true]],
    [["New agent", "claude/opus", "Plus", false]],
  ]);
  expect(agentItems({ agents: { recipients, template: none }, now }, () => {})).toHaveLength(3);
});

test("the agent chosen is the one pressed, or a new one as the template says", () => {
  const onChoose = vi.fn<(to: Destination) => void>();

  for (const { onPress } of agentItems(
    { agents: { recipients, template }, now },
    onChoose,
  ).flat()) {
    onPress();
  }

  expect(onChoose.mock.calls).toStrictEqual([
    [{ agent: recipients[1] }],
    [{ agent: recipients[0] }],
    [{ agent: recipients[2] }],
    [{ template }],
  ]);
});
