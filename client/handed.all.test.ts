import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import type { Reply } from "../shared/replies";
import { asUnfinished } from "../shared/unfinished";
import { agentNow, handedOne, known, knownOf, listed, reader } from "../test/handed";
import { pullThread, threadComment } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { AgentNow } from "./comments";
import { handedOf, sendAllLook } from "./handed";
import { listedThreads } from "./pull-threads";

const [first, second] = listed;

const { viewer } = reader;

const sendsSecond = { threads: [second], isAgain: false, label: "Send 1 to agent" };

const sendsBoth = { threads: [first, second], isAgain: false, label: "Send 2 to agent" };

test("sending the unresolved threads leaves out those an agent has, has waiting, is being sent, or has finished with, and says how many it sends", () => {
  expect(known([]).all).toStrictEqual(sendsBoth);
  expect(
    [
      knownOf({ last: "c0" }),
      knownOf({ queued: true, last: "c0" }),
      knownOf({}, agentNow({ heard: 1200 })),
      known([], {}, new Map([["t1", "Docs pass"]])),
    ].map(({ all }) => all),
  ).toStrictEqual([sendsSecond, sendsSecond, sendsSecond, sendsSecond]);
});

test("sending the unresolved threads sends again those an agent failed at, never started, or that there's no telling of, or that it finished with, with a comment since", () => {
  expect(
    [
      knownOf({}, agentNow({ status: "error", heard: 1200 })),
      knownOf({ queued: true }, agentNow()),
      knownOf({}, null),
      knownOf({ last: "c0" }, agentNow({ heard: 1200 })),
    ].map(({ all }) => all),
  ).toStrictEqual([sendsBoth, sendsBoth, sendsBoth, sendsBoth]);
});

test("once every unresolved thread is with an agent, sending them sends them all again", () => {
  const kept = [handedOne(), handedOne({ thread: "t2" }), handedOne({ thread: "t3" })];

  expect(known(kept).all).toStrictEqual({
    threads: [first, second],
    isAgain: true,
    label: "Send all again",
  });
});

test("sending the unresolved threads looks like what to do next only on the viewer's own pull request, and not to send them again", () => {
  expect([
    sendAllLook({ isAgain: false }, true),
    sendAllLook({ isAgain: true }, true),
  ]).toStrictEqual(["primary", "plain"]);
  expect([
    sendAllLook({ isAgain: false }, false),
    sendAllLook({ isAgain: true }, false),
  ]).toStrictEqual(["plain", "plain"]);
});

test("there's none to send once they're all resolved, or GitHub hides all that they say", () => {
  const hidden = pullThread({ id: "t4", comments: [threadComment({ hidden: "spam" })] });

  const given = {
    listed: [...listed.slice(2), ...listedThreads([hidden], new Map())],
    kept: [],
    agents: new Map(),
    sending: new Map(),
    replies: [],
    replying: undefined,
    reader,
  };

  expect(handedOf(given).all.threads).toStrictEqual([]);
});

// Threads by grace that the viewer has the last word in, then has written in, and then grace alone has,
// each sent to an agent if it's given, as it was before the viewer's word.
const answered = listedThreads(
  [["grace", viewer], ["grace", viewer, "grace"], ["grace"]].map((authors, at) =>
    pullThread({
      id: `t${at}`,
      comments: authors.map((author, id) => threadComment({ id: `c${id}`, author })),
    }),
  ),
  new Map(),
);

function sendsOf(
  isOwn: boolean,
  sent: Partial<HandedThread>[] = [],
  replies: readonly Reply[] = [],
  replying?: string,
): unknown[] {
  const { all } = handedOf({
    listed: answered,
    kept: sent.map((each) => handedOne({ thread: "t0", last: "c0", ...each })),
    agents: new Map(),
    sending: new Map(),
    replies,
    replying,
    reader: { viewer, isOwn },
  });

  return [all.label, ...all.threads.map(({ thread }) => thread.id)];
}

const ended = { at: 9000, failed: false };

test("on the viewer's own pull request, sending the unresolved threads leaves out those they've answered, but one an agent has failed at, never started on, or that's gone, as they haven't answered since it was sent", () => {
  expect(sendsOf(true)).toStrictEqual(["Send 2 to agent", "t1", "t2"]);
  expect(sendsOf(false)).toStrictEqual(["Send 3 to agent", "t0", "t1", "t2"]);
  expect(sendsOf(true, [{ ended }])).toStrictEqual(["Send 2 to agent", "t1", "t2"]);

  const failed = { ended: { ...ended, failed: true } };

  expect(sendsOf(true, [{ ...failed, last: "c1" }])).toStrictEqual([
    "Send 3 to agent",
    "t0",
    "t1",
    "t2",
  ]);
  expect(sendsOf(true, [failed])).toStrictEqual(["Send 2 to agent", "t1", "t2"]);
});

// How sending them together is said, on the viewer's own pull request, once the last was sent to an agent
// that's as given, and answered in a reply pending since then.
function saidAnswered(at: number, agent: AgentNow | null): string {
  return handedOf({
    listed: answered,
    kept: [handedOne({ thread: "t2", last: "c0", queued: true, after: 500 })],
    agents: new Map([["a1", agent]]),
    sending: new Map(),
    replies: [replyOf({ thread: "t2", answers: { last: "c0", at } })],
    replying: undefined,
    reader: { viewer, isOwn: true },
  }).all.label;
}

test("on the viewer's own pull request, a thread an agent never started on, or that's gone, is sent with the rest until they've answered it in a reply saved since it was sent", () => {
  const stopped = [agentNow({ heard: 500 }), null];

  expect(stopped.map((agent) => saidAnswered(1000, agent))).toStrictEqual([
    "Send 2 to agent",
    "Send 2 to agent",
  ]);
  expect(stopped.map((agent) => saidAnswered(1001, agent))).toStrictEqual([
    "Send 1 to agent",
    "Send 1 to agent",
  ]);
});

test("on the viewer's own pull request, a thread they've answered in a reply that's pending isn't sent with the rest until someone else has written since, but one whose agent hasn't finished is, again", () => {
  const reply = replyOf({ thread: "t2", answers: { last: "c0", at: 5000 } });
  const before = replyOf({ id: 2, thread: "t1", answers: { last: "c1", at: 5000 } });
  const has = { thread: "t2", last: "c0" };

  expect(sendsOf(true, [], [reply, before])).toStrictEqual(["Send 1 to agent", "t1"]);
  expect(sendsOf(false, [], [reply])).toStrictEqual(["Send 3 to agent", "t0", "t1", "t2"]);
  expect(sendsOf(true, [{ ...has, ended }], [reply])).toStrictEqual(["Send 1 to agent", "t1"]);
  expect(sendsOf(true, [{ thread: "t1", last: "c2" }, has], [reply])).toStrictEqual([
    "Send all again",
    "t1",
    "t2",
  ]);
});

test("on the viewer's own pull request, a thread they're writing a reply to, or have one unfinished to, isn't sent with the rest, nor sent again", () => {
  const begun = [asUnfinished(replyOf({ thread: "t2" }))];

  expect(sendsOf(true, [], begun)).toStrictEqual(["Send 1 to agent", "t1"]);
  expect(sendsOf(true, [], [], "t1")).toStrictEqual(["Send 1 to agent", "t2"]);
  expect(sendsOf(true, [], begun, "t1")).toStrictEqual(["Send all again"]);
  expect(sendsOf(true, [{ thread: "t1", last: "c2" }], begun)).toStrictEqual([
    "Send all again",
    "t1",
  ]);
  expect(sendsOf(false, [], begun, "t1")).toStrictEqual(["Send 3 to agent", "t0", "t1", "t2"]);
});

test("once every thread that isn't answered is with an agent, sending them again leaves out those that are", () => {
  const others = [
    { thread: "t1", last: "c2", ended },
    { thread: "t2", last: "c0" },
  ];

  expect(sendsOf(true, others)).toStrictEqual(["Send all again", "t1", "t2"]);
  expect(sendsOf(true, [{ ended }, ...others])).toStrictEqual(["Send all again", "t1", "t2"]);
  expect(sendsOf(true, [{}, ...others])).toStrictEqual(["Send all again", "t0", "t1", "t2"]);
  expect(sendsOf(false, [{}, ...others])).toStrictEqual(["Send all again", "t0", "t1", "t2"]);
});

test("until it's known who reads the pull request, a thread anyone has written in since an agent finished with it is sent with the rest, and none is answered", () => {
  const { reader: unknown } = { reader: undefined };

  const { notes, all, isWith } = handedOf({
    listed: answered,
    kept: [handedOne({ thread: "t0", last: "c0", ended }), handedOne({ thread: "t2", last: "c0" })],
    agents: new Map(),
    sending: new Map(),
    replies: [replyOf({ thread: "t1", answers: { last: "c2", at: 1 } })],
    replying: undefined,
    reader: unknown,
  });

  expect([...notes.keys()]).toStrictEqual(["t0", "t2"]);
  expect(all.threads.map(({ thread }) => thread.id)).toStrictEqual(["t0", "t1"]);
  expect(isWith).toBe(true);
});
