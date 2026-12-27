import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import { handedChangedBy } from "../shared/kept-handed";
import type { PullThread } from "../shared/pull-threads";
import { agentNow, handedOne, known, knownOf, listed, reader } from "../test/handed";
import { pullThread, threadComment } from "../test/pull-threads";
import { saidWhole } from "./agent-said";
import type { AgentNow } from "./comments";
import { agentsRead, agentsToRead, describedBy, handedOf, withAgentsSince } from "./handed";
import type { AgentsNow } from "./handed";
import { listedThreads } from "./pull-threads";
import { lastOf } from "./thread-turns";

const [first, second] = listed;

const none: ReadonlyMap<string, string> = new Map();

const unread: AgentsNow = new Map();

// What the first thread says, and since when, once it was sent so.
function says(given: Partial<HandedThread>, agent?: AgentNow | null): unknown[] {
  const note = knownOf(given, agent).notes.get("t1");

  return [note && saidWhole(note.says), note?.since];
}

const { never } = { never: undefined };

const { viewer } = reader;

const running = { status: "running" } as const;

test.each<[string, number, Partial<HandedThread>, AgentNow | undefined]>([
  ["With Docs pass", 1000, {}, never],
  ["With Docs pass", 1000, { after: 500 }, agentNow({ heard: 500 })],
  ["With Docs pass", 1000, {}, agentNow({ ...running, heard: 1200 })],
  ["With Docs pass", 1000, {}, agentNow({ status: "initializing", heard: 1200 })],
  ["Docs pass finished", 9000, {}, agentNow({ heard: 1200, changed: 9000 })],
  ["Docs pass failed", 9000, {}, agentNow({ status: "error", heard: 1200, changed: 9000 })],
  ["With Docs pass", 1000, { after: null }, never],
  ["With Docs pass", 1000, { after: null }, agentNow(running)],
  ["Docs pass finished", 9000, { after: null }, agentNow({ changed: 9000 })],
])(
  "a thread sent to an agent says %s, since %i, by the turn it takes on it, whatever it was doing before: sent as %j, with the agent as %j",
  (written, since, given, agent) => {
    expect(says(given, agent)).toStrictEqual([written, since]);
  },
);

test("a thread queued says so while the agent takes another turn, and that the agent never started it once that ends without it", () => {
  const queued = { queued: true, after: 500 };

  expect(says(queued)).toStrictEqual(["Queued for Docs pass", never]);
  expect(says(queued, agentNow({ ...running, heard: 500 }))).toStrictEqual([
    "Queued for Docs pass",
    never,
  ]);
  expect(says(queued, agentNow({ ...running, heard: 501 }))).toStrictEqual([
    "With Docs pass",
    1000,
  ]);
  expect(says(queued, agentNow({ heard: 501, changed: 9000 }))).toStrictEqual([
    "Docs pass finished",
    9000,
  ]);
  expect(says(queued, agentNow({ heard: 500, changed: 9000 }))).toStrictEqual([
    "Not started by Docs pass",
    never,
  ]);
});

test("a thread says whom it was sent to, and when, once the host no longer has the agent", () => {
  expect(says({}, null)).toStrictEqual(["Sent to Docs pass", 1000]);
  expect(says({ queued: true }, null)).toStrictEqual(["Sent to Docs pass", 1000]);
  expect(says({ after: null }, null)).toStrictEqual(["Sent to Docs pass", 1000]);
});

test("a thread calls the agent what it's called now, or what it was, while it's called nothing", () => {
  const heard = { ...running, heard: 1200 };

  expect(says({}, agentNow({ ...heard, title: "Docs" }))).toStrictEqual(["With Docs", 1000]);
  expect(says({}, agentNow({ ...heard, title: null }))).toStrictEqual(["With Docs pass", 1000]);
});

test("a turn that ended stays so, whatever the agent does next, and is kept once, with what the agent's called", () => {
  const both = [handedOne(), handedOne({ thread: "t2" })];
  const at = agentNow({ heard: 1200, changed: 9000, title: "Docs" });
  const { endings } = known(both, { a1: at });

  expect(endings).toStrictEqual([
    {
      kind: "ended",
      agent: "a1",
      sent: 1000,
      title: "Docs",
      ended: { at: 9000, failed: false },
    },
  ]);

  const kept = handedChangedBy(both, endings);
  const later = known(kept, { a1: agentNow({ ...running, heard: 9500, title: null }) });

  expect(later.notes.get("t2")).toStrictEqual({
    standing: "finished",
    says: { before: "", title: "Docs", after: " finished" },
    since: 9000,
    last: "c1",
    sent: 1000,
  });
  expect(later.endings).toStrictEqual([]);
});

test("a turn that failed is kept as such, and one that's called nothing is, as what it was called", () => {
  const at = agentNow({ status: "error", heard: 1200, changed: 9000, title: null });
  const { endings } = known([handedOne()], { a1: at });

  expect(endings).toMatchObject([{ title: "Docs pass", ended: { at: 9000, failed: true } }]);
  expect(says({ ended: { at: 9000, failed: true } })).toStrictEqual(["Docs pass failed", 9000]);
});

test("each turn that ended is kept, of each agent, and each time one was sent threads, and none that hasn't, or that there's no telling of", () => {
  const two = [handedOne(), handedOne({ thread: "t2", sent: 1100 })];
  const at = agentNow({ heard: 1200 });

  expect(known(two, { a1: at }).endings).toMatchObject([
    { agent: "a1", sent: 1000 },
    { agent: "a1", sent: 1100 },
  ]);
  expect(
    known([handedOne(), handedOne({ thread: "t2", agent: "a2" })], { a1: at, a2: at }).endings,
  ).toHaveLength(2);
  expect(known(two).endings).toStrictEqual([]);
  expect(known(two, { a1: null }).endings).toStrictEqual([]);
  expect(known(two, { a1: agentNow({ ...running, heard: 1200 }) }).endings).toStrictEqual([]);
});

test("nothing's said of a thread that's resolved, or has a comment since it was sent, or was never sent, nor is its agent read", () => {
  const kept = [handedOne({ thread: "t3" }), handedOne({ last: "c0" })];

  expect(known(kept).notes.size).toBe(0);
  expect(known(kept, { a1: agentNow({ heard: 1200 }) }).endings).toStrictEqual([]);
  expect(agentsToRead(listed, kept, viewer)).toStrictEqual([]);
  expect(known([]).notes.size).toBe(0);
});

// Whether the thread says whom it was sent to, with its last comment then by that ID.
function isTold(thread: PullThread, last: string, by = reader): boolean {
  return handedOf({
    listed: listedThreads([thread], new Map()),
    agents: unread,
    sending: none,
    replies: [],
    reader: by,
    kept: [handedOne({ last })],
  }).notes.has("t1");
}

// Threads the viewer writes in, and others, and which of its comments was its last as it was sent.
const sentWithin = fc
  .array(fc.constantFrom(viewer, "grace", null), { minLength: 1, maxLength: 5 })
  .chain((authors) => fc.tuple(fc.constant(authors), fc.nat(authors.length - 1)));

test("a thread says whom it was sent to until someone other than the viewer writes in it, once they're known", () => {
  fc.assert(
    fc.property(sentWithin, ([authors, at]) => {
      const comments = authors.map((author, id) => threadComment({ id: `c${id}`, author }));
      const thread = pullThread({ comments });
      const since = authors.slice(at + 1);

      expect(isTold(thread, `c${at}`)).toBe(since.every((by) => by === viewer));
      expect(isTold(thread, `c${at}`, { viewer: "linus", isOwn: true })).toBe(since.length === 0);
      expect(isTold(thread, "gone")).toBe(false);
    }),
  );
});

test("a thread without a comment left says nothing of when it was sent, with one or without", () => {
  const bare = pullThread({ comments: [] });

  expect([isTold(bare, "c1"), isTold(bare, lastOf(bare))]).toStrictEqual([false, false]);
});

test("a thread being sent says so, whatever it said before, and since no time", () => {
  const sending = new Map([["t1", "Reviewer"]]);

  expect(known([handedOne()], {}, sending).notes.get("t1")).toStrictEqual({
    standing: "sending",
    says: { before: "Sending to ", title: "Reviewer…", after: "" },
    since: never,
    last: "c1",
    sent: Infinity,
  });
});

test("an agent's read while its turn on a thread hasn't ended, once, as of when it was last sent one", () => {
  const kept = [
    handedOne({ sent: 3000 }),
    handedOne({ thread: "t2", sent: 2000 }),
    handedOne({ thread: "t3", sent: 4000 }),
  ];

  const ended = [
    handedOne({ ended: { at: 1, failed: false } }),
    handedOne({ thread: "t2", agent: "a2" }),
  ];

  expect(agentsToRead(listed, kept, viewer)).toStrictEqual([{ agent: "a1", sent: 3000 }]);
  expect(agentsToRead(listed, kept.toReversed(), viewer)).toStrictEqual([
    { agent: "a1", sent: 3000 },
  ]);
  expect(agentsToRead(listed, ended, viewer)).toStrictEqual([{ agent: "a2", sent: 1000 }]);
});

test("the agents read are told by their IDs, those the host no longer has too, but for those not read yet", () => {
  const now = agentNow();
  const toRead = ["a1", "a2", "a3"].map((agent) => ({ agent, sent: 1 }));

  expect([...agentsRead(toRead, [now, undefined, null])]).toStrictEqual([
    ["a1", now],
    ["a3", null],
  ]);
});

test("a thread's described by what's said of the agent it was last sent to, while there's something to say", () => {
  const { notes } = knownOf();

  expect(["t1", "t2"].map((id) => describedBy(notes, { id }, "note"))).toStrictEqual([
    "note",
    undefined,
  ]);
});

test("an agent has threads while one's with it, or queued for it", () => {
  expect([knownOf(), knownOf({ queued: true })].map(({ isWith }) => isWith)).toStrictEqual([
    true,
    true,
  ]);
  expect(
    [
      knownOf({ queued: true }, agentNow()),
      knownOf({}, null),
      knownOf({}, agentNow({ heard: 1200 })),
      knownOf({ ended: { at: 1, failed: false } }),
      knownOf({ last: "c0" }),
    ].map(({ isWith }) => isWith),
  ).toStrictEqual([false, false, false, false, false]);
});

test("the first of the threads that agents still have is told of by when it was sent", () => {
  const threads = listed.map(({ thread }) => thread);

  const kept = [
    handedOne({ thread: "t1", sent: 3000, agent: "a1" }),
    handedOne({ thread: "t2", sent: 2000, agent: "a2" }),
    handedOne({ thread: "t3", sent: 1000, agent: "a1" }),
  ];

  const finished = agentNow({ heard: 2500 });

  expect([
    withAgentsSince(threads, kept, unread, viewer),
    withAgentsSince(threads, kept.toReversed(), new Map([["a1", agentNow(running)]]), viewer),
    withAgentsSince(threads, kept, new Map([["a2", finished]]), viewer),
    withAgentsSince(threads, kept.slice(1), new Map([["a2", finished]]), viewer),
    withAgentsSince([], kept, unread, viewer),
  ]).toStrictEqual([2000, 2000, 3000, undefined, undefined]);
});

// Any agent, by when it was last sent something, or one that's gone.
const anyAgent = fc.option(
  fc
    .record({
      status: fc.constantFrom("initializing", "idle", "running", "error", "closed"),
      heard: fc.integer({ min: 0, max: 3 }),
      changed: fc.nat(5),
    })
    .map(agentNow),
);

// Threads sent to an agent at one time went to it together, so it had been sent the same before each.
const anyKept = fc
  .uniqueArray(
    fc.record({
      thread: fc.constantFrom("t1", "t2", "t3", "gone"),
      agent: fc.constantFrom("a1", "a2"),
      sent: fc.integer({ min: 1, max: 3 }),
      after: fc.option(fc.nat(3)),
      last: fc.constantFrom("c0", "c1"),
      queued: fc.boolean(),
    }),
    { selector: ({ thread }) => thread, maxLength: 4 },
  )
  .map((kept) =>
    kept.map((each) => {
      const { after, queued } =
        kept.find(({ agent, sent }) => agent === each.agent && sent === each.sent) ?? each;

      return handedOne({ ...each, after, queued });
    }),
  );

test("however the agents are doing, sending the unresolved threads sends some, all unresolved, and keeping the turns that ended changes nothing that's said", () => {
  fc.assert(
    fc.property(anyKept, anyAgent, anyAgent, (kept, a1, a2) => {
      const agents = { a1, a2 };
      const now = known(kept, agents);
      const next = known(handedChangedBy(kept, now.endings), agents);

      expect([first, second]).toStrictEqual(expect.arrayContaining([...now.all.threads]));
      expect(now.all.threads.length).toBeGreaterThan(0);
      expect(next).toStrictEqual({ ...now, endings: [] });
    }),
  );
});
