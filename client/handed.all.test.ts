import { expect, test } from "vitest";

import { agentNow, handedOne, known, knownOf, listed } from "../test/handed";
import { pullThread, threadComment } from "../test/pull-threads";
import { handedOf, sendAllLook } from "./handed";
import { listedThreads } from "./pull-threads";

const [first, second] = listed;

const sendsSecond = { threads: [second], isAgain: false, label: "Send 1 to agent" };

const sendsBoth = { threads: [first, second], isAgain: false, label: "Send 2 to agent" };

test("sending the unresolved threads leaves out those an agent has, has waiting, is being sent, or has finished with, and says how many it sends", () => {
  expect(known([]).all).toStrictEqual(sendsBoth);
  expect(
    [
      knownOf(),
      knownOf({ queued: true }),
      knownOf({}, agentNow({ heard: 1200 })),
      known([], {}, new Map([["t1", "Docs pass"]])),
    ].map(({ all }) => all),
  ).toStrictEqual([sendsSecond, sendsSecond, sendsSecond, sendsSecond]);
});

test("sending the unresolved threads sends again those an agent failed at, never started, or that there's no telling of, or with a comment since", () => {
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
  };

  expect(handedOf(given).all.threads).toStrictEqual([]);
});
