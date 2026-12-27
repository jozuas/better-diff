import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import { agentNow, handedNote, handedOne, known, listed, otherNote } from "../test/handed";
import { saidWhole } from "./agent-said";
import type { AgentNow } from "./comments";
import { agentsToRead, stillHaving } from "./handed";
import type { AgentNote } from "./handed";

const [first, second] = listed;

const ended = { at: 9000, failed: false };

// The first thread sent to Auth fixes, and then to Sliding window, each as given.
function twice(
  earlier: Partial<HandedThread> = {},
  later: Partial<HandedThread> = {},
): HandedThread[] {
  return [
    handedOne({ agent: "a1", title: "Auth fixes", ...earlier }),
    handedOne({ agent: "a2", title: "Sliding window", sent: 2000, ...later }),
  ];
}

const running = agentNow({ status: "running", heard: 1200, title: "Auth fixes" });

const asking: AgentNow = {
  ...running,
  pendingPermissions: [
    { id: "p1", provider: "claude", name: "Bash", kind: "tool", title: "Run rm" },
  ],
};

// What the first thread has of the last agent it was sent to, and then of the others.
function notesOf(
  kept: readonly HandedThread[],
  agents?: Record<string, AgentNow | null>,
): AgentNote[] {
  const note = known(kept, agents).notes.get("t1");

  return note === undefined ? [] : [note, ...note.others];
}

// What it says of each.
function saysOf(...of: Parameters<typeof notesOf>): string[] {
  return notesOf(...of).map(({ says }) => saidWhole(says));
}

// Their IDs.
function idsOf(...of: Parameters<typeof notesOf>): (string | undefined)[] {
  return notesOf(...of).map(({ agent }) => agent);
}

test("a thread sent to another agent says how far that has got, and then which of those it was sent to before still has it, or needs permission", () => {
  expect(saysOf(twice())).toStrictEqual(["With Sliding window", "Auth fixes still has it"]);
  expect(saysOf(twice({ queued: true }, { ended }))).toStrictEqual([
    "Sliding window finished",
    "Auth fixes still has it",
  ]);
  expect(saysOf(twice({}, { ended }), { a1: { ...running, title: "Auth" } })).toStrictEqual([
    "Sliding window finished",
    "Auth still has it",
  ]);
  expect(saysOf(twice({}, { ended }), { a1: asking })).toStrictEqual([
    "Sliding window finished",
    "Auth fixes needs permission",
  ]);
});

test("a thread says nothing more of an agent it was sent to before the last once that's finished, or failed, never started, or is gone, though what's kept says nothing of that yet", () => {
  const stopped = [
    agentNow({ heard: 1200 }),
    agentNow({ status: "error", heard: 1200 }),
    agentNow({ heard: 500 }),
    null,
  ];

  const kept = twice({ queued: true, after: 500 }, { ended });

  expect(stopped.map((agent) => saysOf(kept, { a1: agent }))).toStrictEqual(
    stopped.map(() => ["Sliding window finished"]),
  );
});

test("while an agent it was sent to before the last still has a thread, that's read, the thread isn't sent with the rest, and it's with an agent", () => {
  const kept = twice({}, { ended });

  expect(agentsToRead(listed, kept)).toStrictEqual([{ agent: "a1", sent: 1000 }]);
  expect(known(kept)).toMatchObject({ isWith: true, all: { threads: [second] } });
  expect(known(kept, { a1: agentNow({ heard: 1200 }) }).isWith).toBe(false);

  const failed = twice({}, { ended: { ...ended, failed: true } });

  expect(known(failed).all.threads).toStrictEqual([second]);
  expect(known(failed, { a1: null }).all.threads).toStrictEqual([first, second]);
});

test("what a thread says of an agent has its ID, to open it by, unless the host no longer has it", () => {
  const has = { a1: running, a2: running };

  expect([idsOf(twice()), idsOf(twice(), has)]).toStrictEqual([
    ["a2", "a1"],
    ["a2", "a1"],
  ]);
  expect(idsOf(twice(), { ...has, a2: null })).toStrictEqual([undefined, "a1"]);
});

test("the turn of an agent it was sent to before the last is told of as ended once it has", () => {
  const { endings } = known(twice(), { a1: agentNow({ heard: 1200, changed: 9000 }), a2: running });

  expect(endings).toMatchObject([{ kind: "ended", agent: "a1", sent: 1000, ended }]);
});

test("the agents that still have a thread are those it's with, or queued for, or that need permission, the last it was sent to first", () => {
  const others = (["queued", "permission", "with"] as const).map((standing) =>
    otherNote(standing, { standing }),
  );

  const last = handedNote({ standing: "with", others });

  expect(stillHaving(last)).toStrictEqual([last, ...others]);
  expect(
    (["sending", "finished", "failed", "dropped", "unknown"] as const).map((standing) =>
      stillHaving(handedNote({ standing })),
    ),
  ).toStrictEqual([[], [], [], [], []]);
  expect(stillHaving(known([]).notes.get("t1"))).toStrictEqual([]);
});
