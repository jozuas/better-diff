import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread } from "../shared/pull-threads";
import { handedNote, otherNote, stuckNote } from "../test/handed";
import { pullThread, pullThreads, threadComment } from "../test/pull-threads";
import { saidWhole } from "./agent-said";
import type { HandedNote } from "./handed";
import { listedThreads } from "./pull-threads";
import { isHidden, isWaiting } from "./thread-turns";
import type { Reader } from "./thread-turns";
import { stuckOn, turnOn, turnsOf, turnsOn } from "./whose-turn";
import type { TurnsHere } from "./whose-turn";

const standings = [
  "sending",
  "queued",
  "with",
  "permission",
  "finished",
  "failed",
  "dropped",
  "unknown",
] as const;

// What some of the threads say of an agent, each sent it with one of a few comments the last in it.
const notes = fc
  .uniqueArray(
    fc.record({
      id: fc.constantFrom("t1", "t2", "t3", "t4", "t5", "t6"),
      standing: fc.constantFrom(...standings),
      last: fc.constantFrom("c1", "c2"),
    }),
    { selector: ({ id }) => id },
  )
  .map((each) => new Map(each.map(({ id, ...note }) => [id, handedNote(note)])));

const reader = fc.record({ viewer: fc.constantFrom("ada", "grace"), isOwn: fc.boolean() });

// Whose turn it is where there are no agents.
function turnWithout(thread: PullThread, reads: Reader): "viewer" | "other" {
  return isWaiting(thread, reads) ? "viewer" : "other";
}

const own = { viewer: "ada", isOwn: true };

// A thread ada has the last word in, so that by what's said in it, it waits for someone else.
const answered = pullThread({
  comments: [threadComment({ author: "grace" }), threadComment({ id: "c2" })],
});

const nothing: TurnsHere = { notes: new Map(), answered: new Map(), seen: [] };

// Whose turn it is while the thread says that of an agent, on ada's own pull request, and since when
// she has answered it in a reply that's pending, if she has.
function turnWith(note: Partial<HandedNote>, thread: PullThread = answered, at?: number) {
  return turnOn(thread, {
    ...own,
    notes: new Map([[thread.id, handedNote({ sent: 1000, ...note })]]),
    answered: new Map(at === undefined ? [] : [[thread.id, at]]),
    seen: [],
  });
}

test("on the viewer's own pull request, a thread's an agent's turn while one has it, and the viewer's to look at once it's stopped, however", () => {
  expect(standings.map((standing) => turnWith({ standing, last: "c2" }))).toStrictEqual([
    "agent",
    "agent",
    "agent",
    "viewer",
    "viewer",
    "viewer",
    "viewer",
    "viewer",
  ]);
});

test("once the viewer's written in a thread since an agent was sent it, it's the turn it is by that, but while the agent still has it, or needs permission", () => {
  expect(standings.map((standing) => turnWith({ standing, last: "c1" }))).toStrictEqual([
    "agent",
    "agent",
    "agent",
    "viewer",
    "other",
    "other",
    "other",
    "other",
  ]);
});

test("once someone else has written in a thread since an agent was sent it, it's the viewer's turn, however far the agent has got, until they've answered that", () => {
  const asked = pullThread({
    comments: [threadComment(), threadComment({ id: "c2", author: "grace" })],
  });

  expect(standings.map((standing) => turnWith({ standing }, asked))).toStrictEqual(
    standings.map(() => "viewer"),
  );
  expect(standings.map((standing) => turnWith({ standing }, asked, 1001))).toStrictEqual([
    "agent",
    "agent",
    "agent",
    "viewer",
    "other",
    "other",
    "other",
    "other",
  ]);
});

test("a thread's an agent's turn while any it was sent to goes on with it, however far the last has got, and the viewer's while any needs permission", () => {
  const has = otherNote("a2", { standing: "queued" });
  const asks = otherNote("a3", { standing: "permission" });

  expect(
    standings.map((standing) => turnWith({ standing, others: [has], last: "c1" })),
  ).toStrictEqual(["agent", "agent", "agent", "viewer", "agent", "agent", "agent", "agent"]);
  expect(
    standings.map((standing) => turnWith({ standing, others: [has, asks], last: "c1" })),
  ).toStrictEqual(standings.map(() => "viewer"));
});

test("a comment GitHub hides doesn't take a thread's turn from the agent that has it", () => {
  const spammed = pullThread({
    comments: [threadComment(), threadComment({ id: "c2", author: "grace", hidden: "spam" })],
  });

  expect([
    turnWith({ standing: "with" }, spammed),
    turnWith({ standing: "finished" }, spammed),
  ]).toStrictEqual(["agent", "viewer"]);
});

test("a thread the viewer has answered in a reply that's pending since an agent was sent it is no longer theirs, but while the agent still has it, or needs permission", () => {
  const asked = pullThread({ comments: [threadComment({ author: "grace" })] });
  const nobody = { ...own, ...nothing };

  expect([
    turnOn(asked, nobody),
    turnOn(asked, { ...nobody, answered: new Map([[asked.id, 1]]) }),
    turnOn(asked, { ...nobody, answered: new Map([["t2", 1]]) }),
  ]).toStrictEqual(["viewer", "other", "viewer"]);
  expect(standings.map((standing) => turnWith({ standing }, asked, 1001))).toStrictEqual([
    "agent",
    "agent",
    "agent",
    "viewer",
    "other",
    "other",
    "other",
    "other",
  ]);
});

test("a thread the viewer resolved, that someone else has written in since, is theirs until they've answered it, on whosever pull request", () => {
  const written = pullThread({
    isResolved: true,
    resolvedBy: "ada",
    comments: [threadComment({ author: "grace" }), threadComment({ id: "c2", author: "grace" })],
  });

  const seen = [{ thread: written.id, last: "c1" }];

  expect(
    [
      { ...nothing, seen },
      { ...nothing, seen, answered: new Map([[written.id, 1]]) },
      { ...nothing, seen: [{ thread: written.id, last: "c2" }] },
      nothing,
    ].map((here) => turnOn(written, turnsOf({ viewer: "ada", isOwn: false }, here))),
  ).toStrictEqual(["viewer", "other", "other", "other"]);
});

test("a thread an agent was sent with the viewer's pending reply to it is theirs to look at once the agent has stopped", () => {
  const asked = pullThread({ comments: [threadComment({ author: "grace" })] });

  expect(
    [999, 1000, 1001].map((at) => turnWith({ standing: "finished" }, asked, at)),
  ).toStrictEqual(["viewer", "viewer", "other"]);
});

test("whatever agents have, a thread on someone else's pull request, or one that's resolved, or that no agent was sent, is the viewer's turn while it waits for them, and one GitHub hides all of is never anyone's here", () => {
  fc.assert(
    fc.property(pullThreads, reader, notes, (threads, reads, said) => {
      for (const thread of threads) {
        const turns = [
          turnOn({ ...thread, isResolved: true }, turnsOf(reads, { ...nothing, notes: said })),
          turnOn(thread, turnsOf({ ...reads, isOwn: false }, { ...nothing, notes: said })),
          turnOn(thread, turnsOf(reads, nothing)),
        ];

        expect(turns).toStrictEqual([
          turnWithout({ ...thread, isResolved: true }, reads),
          turnWithout(thread, { ...reads, isOwn: false }),
          turnWithout(thread, reads),
        ]);
      }

      const hidden = threads
        .filter(isHidden)
        .map((each) => turnOn(each, turnsOf(reads, { ...nothing, notes: said })));

      expect(hidden.filter((turn) => turn !== "other")).toStrictEqual([]);
    }),
  );
});

test("the threads counted are each the viewer's turn or an agent's, and none is while nobody's known to read them", () => {
  fc.assert(
    fc.property(pullThreads, reader, notes, (threads, reads, said) => {
      const turns = turnsOf(reads, { ...nothing, notes: said });
      const each = threads.map((thread) => turnOn(thread, turns));
      const others = each.filter((turn) => turn === "other");
      const listed = listedThreads(threads, new Map());
      const { waiting, withAgents } = turnsOn(listed, turns);

      expect(waiting + withAgents + others.length).toBe(threads.length);
      expect(withAgents > 0).toBe(each.includes("agent"));
      expect(turnsOn(listed)).toStrictEqual({ waiting: 0, withAgents: 0 });
    }),
  );
});

test("an agent that failed at a thread is told of until the viewer has answered it in a reply that's pending, and one that needs permission goes on being", () => {
  const listed = listedThreads(
    ["t1", "t2"].map((id) => pullThread({ id })),
    new Map(),
  );

  const failed = new Map([
    ["t1", stuckNote("failed", "Tests")],
    ["t2", stuckNote("permission", "Docs")],
  ]);

  expect(
    [1000, 1001].map((at) =>
      stuckOn(listed, {
        viewer: "ada",
        notes: failed,
        answered: new Map([
          ["t1", at],
          ["t2", at],
        ]),
      }).map(({ says }) => saidWhole(says)),
    ),
  ).toStrictEqual([["Tests failed", "Docs needs permission"], ["Docs needs permission"]]);
});

test("an agent that needs permission to go on with a thread is told of though the thread was sent to another since, which is told of too where it failed, until the viewer has answered", () => {
  const listed = listedThreads([pullThread()], new Map());

  const others = [otherNote("a2", stuckNote("permission", "Docs")), otherNote("a3")];

  expect(
    [1000, 1001].map((at) =>
      stuckOn(listed, {
        viewer: "ada",
        notes: new Map([["t1", stuckNote("failed", "Tests", { others })]]),
        answered: new Map([["t1", at]]),
      }).map(({ says }) => saidWhole(says)),
    ),
  ).toStrictEqual([["Tests failed", "Docs needs permission"], ["Docs needs permission"]]);
});

test("agents stuck at threads are each told of once, until the viewer's written there since, but for permission", () => {
  const listed = listedThreads(
    ["t1", "t2", "t3", "t4", "t5"].map((id) => pullThread({ id, comments: answered.comments })),
    new Map(),
  );

  const said = new Map([
    ["t1", stuckNote("permission", "Docs", { last: "c1" })],
    ["t2", stuckNote("failed", "Tests", { last: "c2" })],
    ["t3", stuckNote("permission", "Docs", { last: "c2" })],
    ["t4", stuckNote("failed", "Lint", { last: "c1" })],
    ["gone", stuckNote("failed", "Build")],
  ]);

  expect(
    stuckOn(listed, { ...own, ...nothing, notes: said }).map(({ says }) => saidWhole(says)),
  ).toStrictEqual(["Docs needs permission", "Tests failed"]);
  expect(
    stuckOn(listed, { viewer: "grace", answered: new Map(), notes: said }).map(({ says }) =>
      saidWhole(says),
    ),
  ).toStrictEqual(["Docs needs permission", "Tests failed", "Lint failed"]);
  expect(
    stuckOn(listed, {
      ...own,
      ...nothing,
      notes: new Map([["t1", handedNote({ standing: "finished", last: "c2" })]]),
    }),
  ).toStrictEqual([]);
});
