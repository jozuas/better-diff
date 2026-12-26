import { expect, test, vi } from "vitest";

import { agentItems, keepsShut, nothingOffered, offeredBy } from "./agent-items";
import type { Agents, Destination } from "./feedback";

const now = Date.UTC(2026, 0, 1, 12);

const recipients: Agents["recipients"] = [
  { id: "a1", label: "Busy", state: "working", active: now },
  { id: "a2", label: "Reviewer", state: "idle", active: now - 60_000 },
  { id: "a3", label: "Gone", state: "unavailable", active: now },
];

const template = { provider: "claude", model: "opus", mode: "plan", thinking: "high" };

const listed = { recipients, template: undefined };

const none = { recipients: [], template: undefined };

const { agents: unread } = { agents: undefined };

test("a menu of agents offers those listed only where there's something to send them", () => {
  expect(offeredBy({ sendable: true, others: false }, listed)).toStrictEqual({
    agents: listed,
    others: false,
  });
  expect(offeredBy({ sendable: false, others: true }, listed)).toStrictEqual({
    agents: undefined,
    others: true,
  });
});

const first = { disabled: false, listsFirst: true };

test("a menu of agents can't be opened where there's none to send to, unless it has something else, or they're listed only as it opens", () => {
  expect(
    [listed, { recipients: [], template }, none, unread].map((agents) =>
      keepsShut(first, { agents, others: false }),
    ),
  ).toStrictEqual([false, false, true, true]);
  expect(keepsShut(first, { agents: none, others: true })).toBe(false);
  expect(keepsShut({ disabled: false, listsFirst: false }, { agents: unread, others: false })).toBe(
    false,
  );
});

test("a menu of agents can't be opened while something's being sent", () => {
  expect(
    [first, { ...first, listsFirst: false }].map((each) =>
      keepsShut({ ...each, disabled: true }, { agents: listed, others: true }),
    ),
  ).toStrictEqual([true, true]);
});

test("in place of a menu with nothing to choose, it's said why", () => {
  const { error } = { error: null };

  expect(nothingOffered({ agents: none, others: false }, error)).toBe(
    "Start an agent in this workspace to send it feedback.",
  );
  expect(nothingOffered({ agents: unread, others: false }, new Error("Timed out"))).toBe(
    "Couldn't list the workspace's agents: Timed out",
  );
  expect([
    nothingOffered({ agents: listed, others: false }, new Error("Timed out")),
    nothingOffered({ agents: none, others: true }, error),
  ]).toStrictEqual([undefined, undefined]);
});

test("a menu of agents that aren't listed has none", () => {
  expect(agentItems({ agents: unread, now }, () => {})).toStrictEqual([]);
});

test("a menu of agents lists those not at work, those at work, and those it can't be sent to, disabled, and last a new one, each with what it's doing", () => {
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
  expect(agentItems({ agents: listed, now }, () => {})).toHaveLength(3);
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
