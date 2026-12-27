import { expect, test } from "vitest";

import { handedOne, listed } from "../test/handed";
import { threadsRead } from "../test/pull-threads";
import { versionsSent } from "./handed";

const read = threadsRead({ threads: listed.map(({ thread }) => thread) });

const ended = { at: 9000, failed: false };

test("a thread's file has the version it was sent with to tell a change by once the agent's turn on it has ended, however, until it's resolved", () => {
  const sent = { version: "100644 aaaa", ended };

  const kept = [
    handedOne(sent),
    handedOne({ ...sent, thread: "t2", ended: { ...ended, failed: true } }),
    handedOne({ ...sent, thread: "t3" }),
  ];

  expect([...versionsSent(read, kept)]).toStrictEqual([
    ["t1", "100644 aaaa"],
    ["t2", "100644 aaaa"],
  ]);
});

test("a thread's file has the version it was last sent with, though an agent it was sent to before still has it", () => {
  const kept = [
    handedOne({ version: "100644 aaaa" }),
    handedOne({ version: "100644 bbbb", agent: "a2", sent: 2000, ended }),
  ];

  expect([...versionsSent(read, kept)]).toStrictEqual([["t1", "100644 bbbb"]]);
});

test("there's no version to tell a change by while the agent has the thread, or where it wasn't kept, or before the threads are read", () => {
  const { unread } = { unread: undefined };

  expect(versionsSent(read, [handedOne({ version: "100644 aaaa" })]).size).toBe(0);
  expect(versionsSent(read, [handedOne({ ended })]).size).toBe(0);
  expect(versionsSent(unread, [handedOne({ version: "100644 aaaa", ended })]).size).toBe(0);
});
