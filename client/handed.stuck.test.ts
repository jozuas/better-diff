import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import { agentNow, handedNote, handedOne, knownOf } from "../test/handed";
import type { AgentNow } from "./comments";
import { isStuck } from "./handed";

// An agent that waits for permission to run a command, last sent something then.
function asking(heard: number): AgentNow {
  return agentNow({
    status: "running",
    heard,
    pendingPermissions: [
      { id: "p1", provider: "claude", name: "Bash", kind: "tool", title: "Run rm" },
    ],
  });
}

test.each<[string, Partial<HandedThread>, AgentNow]>([
  ["with it", {}, asking(1200)],
  ["taking another turn, which it's queued behind", { queued: true, after: 500 }, asking(500)],
])(
  "a thread whose agent's %s says it needs permission, and since no time, and the agent still has it",
  (_, given, agent) => {
    const { notes, endings, all, isWith } = knownOf(given, agent);

    expect(notes.get("t1")).toStrictEqual({
      agent: "a1",
      standing: "permission",
      says: { before: "", title: "Docs pass", after: " needs permission" },
      since: undefined,
      others: [],
      last: "c1",
      sent: 1000,
    });
    expect([endings, isWith]).toStrictEqual([[], true]);
    expect(all).toMatchObject({ label: "Send 1 to agent", threads: [{ thread: { id: "t2" } }] });
  },
);

test("once an agent has finished with a thread, or failed at it, that stays so though it needs permission for what it does next", () => {
  const { notes } = knownOf({ ended: { at: 2000, failed: true } }, asking(3000));

  expect(notes.get("t1")).toMatchObject({ says: { title: "Docs pass", after: " failed" } });
});

test("an agent's stuck once it needs permission, or failed", () => {
  expect(
    (
      [
        "sending",
        "queued",
        "with",
        "permission",
        "finished",
        "failed",
        "dropped",
        "unknown",
      ] as const
    ).filter((standing) => isStuck(handedNote({ standing }))),
  ).toStrictEqual(["permission", "failed"]);
});

test("a thread says which of its comments was the last as it was sent", () => {
  expect(knownOf(handedOne()).notes.get("t1")?.last).toBe("c1");
});
