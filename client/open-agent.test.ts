import { expect, test } from "vitest";

import { handedNote, otherNote, stuckNote } from "../test/handed";
import type { HandedNote } from "./handed";
import { agentOf, agentOpener, openLabel } from "./open-agent";
import { openerOf } from "./send-context";

const { nothing } = { nothing: undefined };

// The agents opened, by their IDs, and what opens one there, as Paseo gives plugins it.
function paseo() {
  const opened: string[] = [];

  return {
    opened,
    openAgent: agentOpener({
      openAgent: ({ agentId }) => {
        opened.push(agentId);
      },
      openWorkspace: () => {},
    }),
  };
}

// What opens the agent that the thread was sent to, given what it says of it, if anything.
function openerWith(
  openAgent: ReturnType<typeof agentOpener>,
  note?: HandedNote,
): ReturnType<typeof openerOf> {
  return openerOf(
    { openAgent, notes: new Map(note === undefined ? [] : [["t1", note]]) },
    { id: "t1" },
  );
}

test("a thread opens the agent it was sent to, while there's one to open", () => {
  const { opened, openAgent } = paseo();

  openerWith(openAgent, handedNote())?.();

  expect(opened).toStrictEqual(["a1"]);
  expect([
    openerWith(openAgent, handedNote({ agent: nothing })),
    openerWith(openAgent),
  ]).toStrictEqual([nothing, nothing]);
});

test("a thread opens no agent where Paseo gives plugins nothing to open one with", () => {
  expect(openerWith(agentOpener(nothing), handedNote())).toBeUndefined();
});

test("of several agents, a thread opens the one that needs permission, or else the last it was sent to, or where that's gone, another that still has it", () => {
  const others = [otherNote("a2"), otherNote("a3", stuckNote("permission", "Docs"))];

  expect(agentOf(handedNote({ others }))).toBe("a3");
  expect(agentOf(stuckNote("permission", "Tests", { others }))).toBe("a1");
  expect(agentOf(stuckNote("failed", "Tests", { others: [otherNote("a2")] }))).toBe("a1");
  expect(agentOf(handedNote({ agent: nothing, others: [otherNote("a2")] }))).toBe("a2");
});

test("what opens an agent is called by the agent's title", () => {
  expect(openLabel(handedNote().says)).toBe("Open Docs pass");
});
