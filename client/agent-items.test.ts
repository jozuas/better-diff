import { expect, test, vi } from "vitest";

import { agentItems, menuNow, nothingOffered, unsendableSaid } from "./agent-items";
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

const startOne = "Start an agent in this workspace to send it feedback.";

test("in place of a menu with nothing to choose, it's said why", () => {
  const { error } = { error: null };

  expect(nothingOffered(none, error)).toBe(startOne);
  expect(nothingOffered(unread, new Error("Timed out"))).toBe(
    "Couldn't list the workspace's agents: Timed out",
  );
  expect(nothingOffered(listed, new Error("Timed out"))).toBeUndefined();
});

test("the review says why its comments can't be sent to an agent, once the agents have been asked for, and nothing without any", () => {
  const asked = { isPending: false, error: null };

  expect(unsendableSaid({ ...asked, data: none }, true)).toBe(startOne);
  expect([
    unsendableSaid({ ...asked, data: none }, false),
    unsendableSaid({ ...asked, data: listed }, true),
    unsendableSaid({ isPending: true, error: null, data: unread }, true),
  ]).toStrictEqual([undefined, undefined, undefined]);
});

test("an open menu closes by itself once nothing can be sent, which one that was closed already does not", () => {
  const opened = { agents: listed, point: { x: 8, y: 9 }, now };
  const { shown: closed } = menuNow(opened, true);

  expect(menuNow(opened, false)).toStrictEqual({ shown: opened, isTaken: false });
  expect(menuNow(opened, true)).toStrictEqual({ shown: closed, isTaken: true });
  expect([closed, menuNow(closed, true).isTaken]).toStrictEqual([undefined, false]);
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

test("the agent that knows what's sent says so after what it's doing, where it's listed all the same, and no other does", () => {
  const agents = { recipients, template };

  function saidOf(agent: string): unknown[] {
    return agentItems({ agents, now, knowing: { agent, says: "has it" } }, () => {})
      .flat()
      .map(({ label, detail, knows }) => [label, detail, knows]);
  }

  const reviewer = ["Reviewer", "1m ago", false];
  const busy = ["Busy", "Working", false];

  const others = [
    ["Gone", "Unavailable", false],
    ["New agent", "claude/opus", false],
  ];

  expect(saidOf("a1")).toStrictEqual([reviewer, ["Busy", "Working · has it", true], ...others]);
  expect(saidOf("a2")).toStrictEqual([["Reviewer", "1m ago · has it", true], busy, ...others]);
  expect(saidOf("gone since")).toStrictEqual([reviewer, busy, ...others]);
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
