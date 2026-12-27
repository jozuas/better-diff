import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import { handedOne, listed, reader } from "../test/handed";
import { pullThread, threadComment } from "../test/pull-threads";
import { handedAgain, handedWith } from "./handing";
import { listedThreads } from "./pull-threads";

const handing = {
  agent: "a1",
  title: "Docs",
  sent: 7000,
  after: 5,
  queued: true,
  versions: new Map([["b.txt", "100644 bbbb"]]),
};

const { versions: _versions, ...went } = handing;

const { viewer } = reader;

// As it was sent, once those were before.
function sentAfter(path: string, ...kept: HandedThread[]): HandedThread {
  return handedWith({ thread: pullThread(), path }, handing, { kept });
}

const plain = { ...went, thread: "t1", last: "c1" };

test("a thread's kept as sent with the version its file was then, where that's known, up to its last comment", () => {
  expect([sentAfter("a.txt"), sentAfter("b.txt")]).toStrictEqual([
    plain,
    { ...plain, version: "100644 bbbb" },
  ]);
});

test("a thread sent again keeps the version its file was as it was sent before, whoever has written in it since", () => {
  const version = "100644 aaaa";

  expect(
    ["c0", "c1"].map((last) => sentAfter("b.txt", handedOne({ version, last }))),
  ).toStrictEqual([
    { ...plain, version },
    { ...plain, version },
  ]);
  expect(
    [handedOne(), handedOne({ version, thread: "t2" })].map(
      (each) => sentAfter("b.txt", each).version,
    ),
  ).toStrictEqual(["100644 bbbb", "100644 bbbb"]);
});

test("a thread sent to another agent keeps the version its file was as it was last sent", () => {
  const kept = [
    handedOne({ version: "100644 aaaa" }),
    handedOne({ version: "100644 cccc", agent: "a2", sent: 2000 }),
  ];

  expect(sentAfter("b.txt", ...kept).version).toBe("100644 cccc");
});

const onA = [{ path: "b.txt" }, { path: "a.txt" }];

// The threads sent again with a review of comments on the files, once the first and the second were sent as
// given, by their IDs.
function again(kept: Parameters<typeof handedOne>[0][], comments = onA): string[] {
  const before = { viewer, kept: kept.map((each) => handedOne(each)) };

  return handedAgain(listed, comments, handing, before).map(({ thread }) => thread);
}

test("a review sent to an agent sends it the threads again that it has, or had, on the files its comments are on, and none it was never sent", () => {
  const ended = { at: 2000, failed: false };

  expect(again([{}, { thread: "t2", ended }])).toStrictEqual(["t1", "t2"]);
  expect(again([{ agent: "a2" }, { thread: "t2" }])).toStrictEqual(["t2"]);
  expect(again([{}], [{ path: "b.txt" }])).toStrictEqual([]);
  expect(again([])).toStrictEqual([]);
});

test("a review sends a thread again to an agent that still has it, though it was sent to another since", () => {
  expect(again([{}, { agent: "a2", sent: 2000 }])).toStrictEqual(["t1"]);
});

test("a resolved thread isn't sent again with a review", () => {
  expect(again([{ thread: "t3" }])).toStrictEqual([]);
});

// A thread of grace's on a.txt, as listed, with what they wrote in it since.
function wrote(...authors: string[]): ReturnType<typeof listedThreads> {
  const comments = ["grace", ...authors].map((author, id) =>
    threadComment({ id: `c${id}`, author }),
  );

  return listedThreads([pullThread({ comments })], new Map());
}

test("a thread sent again with a review is kept as sent up to its last comment, but where someone else has written in it since it was sent before, as the review doesn't have that", () => {
  const before = { kept: [handedOne({ last: "c0" })], viewer };

  expect(
    [wrote(), wrote(viewer), wrote("grace"), wrote("grace", viewer)].map((each) =>
      handedAgain(each, onA, handing, before).map(({ last }) => last),
    ),
  ).toStrictEqual([["c0"], ["c1"], ["c0"], ["c0"]]);
});

test("a thread sent again is kept as sent then, as the review went", () => {
  const before = { kept: [handedOne()], viewer };

  expect(handedAgain(listed, onA, handing, before)).toStrictEqual([plain]);
});
