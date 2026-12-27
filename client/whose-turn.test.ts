import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread } from "../shared/pull-threads";
import { handedNote } from "../test/handed";
import { pullThread, pullThreads, threadComment } from "../test/pull-threads";
import type { HandedNote } from "./handed";
import { listedThreads } from "./pull-threads";
import { isHidden, isWaiting } from "./thread-turns";
import type { Reader } from "./thread-turns";
import { stuckOn, turnOn, turnsOf, turnsOn } from "./whose-turn";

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

// Whose turn it is while the thread says that of an agent, on ada's own pull request.
function turnWith(note: Partial<HandedNote>, thread: PullThread = answered) {
  return turnOn(thread, { ...own, notes: new Map([[thread.id, handedNote(note)]]) });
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

test("once someone's written in a thread since an agent was sent it, it's the turn it is by that, but while the agent still has it, or needs permission", () => {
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

  const asked = pullThread({ comments: [threadComment({ id: "c2", author: "grace" })] });

  expect(turnWith({ standing: "finished", last: "c1" }, asked)).toBe("viewer");
});

test("whatever agents have, a thread on someone else's pull request, or one that's resolved, or that no agent was sent, is the viewer's turn while it waits for them, and one GitHub hides all of is never anyone's here", () => {
  fc.assert(
    fc.property(pullThreads, reader, notes, (threads, reads, said) => {
      for (const thread of threads) {
        const turns = [
          turnOn({ ...thread, isResolved: true }, turnsOf(reads, said)),
          turnOn(thread, turnsOf({ ...reads, isOwn: false }, said)),
          turnOn(thread, turnsOf(reads, new Map())),
        ];

        expect(turns).toStrictEqual([
          turnWithout({ ...thread, isResolved: true }, reads),
          turnWithout(thread, { ...reads, isOwn: false }),
          turnWithout(thread, reads),
        ]);
      }

      const hidden = threads.filter(isHidden).map((each) => turnOn(each, turnsOf(reads, said)));

      expect(hidden.filter((turn) => turn !== "other")).toStrictEqual([]);
    }),
  );
});

test("the threads counted are each the viewer's turn or an agent's, and none is while nobody's known to read them", () => {
  fc.assert(
    fc.property(pullThreads, reader, notes, (threads, reads, said) => {
      const turns = turnsOf(reads, said);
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

test("agents stuck at threads are each told of once, until someone's written there since, but for permission", () => {
  const listed = listedThreads(
    ["t1", "t2", "t3", "t4", "t5"].map((id) => pullThread({ id, comments: answered.comments })),
    new Map(),
  );

  const said = new Map([
    ["t1", handedNote({ standing: "permission", says: "Docs needs permission", last: "c1" })],
    ["t2", handedNote({ standing: "failed", says: "Tests failed", last: "c2" })],
    ["t3", handedNote({ standing: "permission", says: "Docs needs permission", last: "c2" })],
    ["t4", handedNote({ standing: "failed", says: "Lint failed", last: "c1" })],
    ["gone", handedNote({ standing: "failed", says: "Build failed" })],
  ]);

  expect(stuckOn(listed, said)).toStrictEqual(["Docs needs permission", "Tests failed"]);
  expect(
    stuckOn(listed, new Map([["t1", handedNote({ standing: "finished", last: "c2" })]])),
  ).toStrictEqual([]);
});
