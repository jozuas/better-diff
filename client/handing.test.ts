import { expect, test } from "vitest";

import type { HandedThread } from "../shared/handed";
import { handedOne, listed, reader } from "../test/handed";
import { pullThread } from "../test/pull-threads";
import { handedAgain, handedWith } from "./handing";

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
  return handedWith({ thread: pullThread(), path }, handing, { kept, viewer });
}

const plain = { ...went, thread: "t1", last: "c1" };

test("a thread's kept as sent with the version its file was then, where that's known, up to its last comment", () => {
  expect([sentAfter("a.txt"), sentAfter("b.txt")]).toStrictEqual([
    plain,
    { ...plain, version: "100644 bbbb" },
  ]);
});

test("a thread sent again keeps the version its file was as it was sent before, until someone else has written in it since", () => {
  const version = "100644 aaaa";

  expect(sentAfter("b.txt", handedOne({ version }))).toStrictEqual({ ...plain, version });
  expect(
    [handedOne({ version, last: "c0" }), handedOne(), handedOne({ version, thread: "t2" })].map(
      (each) => sentAfter("b.txt", each).version,
    ),
  ).toStrictEqual(["100644 bbbb", "100644 bbbb", "100644 bbbb"]);
});

const onA = [{ path: "b.txt" }, { path: "a.txt" }];

// The threads sent again with a review of comments on the files, once the first and the second were sent as
// given, by their IDs.
function again(kept: Parameters<typeof handedOne>[0][], comments = onA): string[] {
  const before = { viewer, kept: kept.map((each) => handedOne(each)) };

  return handedAgain(listed, comments, handing, before).map(({ thread }) => thread);
}

test("a review sent to an agent sends it the threads again that it has, or had, on the files its comments are on, and no other agent's", () => {
  const ended = { at: 2000, failed: false };

  expect(again([{}, { thread: "t2", ended }])).toStrictEqual(["t1", "t2"]);
  expect(again([{ agent: "a2" }, { thread: "t2" }])).toStrictEqual(["t2"]);
  expect(again([{}], [{ path: "b.txt" }])).toStrictEqual([]);
  expect(again([])).toStrictEqual([]);
});

test("a thread someone else has written in since it was sent isn't sent again with a review, nor is a resolved one", () => {
  expect(again([{ last: "c0" }, { thread: "t3" }])).toStrictEqual([]);
});

test("a thread sent again is kept as sent then, as the review went", () => {
  const before = { kept: [handedOne()], viewer };

  expect(handedAgain(listed, onA, handing, before)).toStrictEqual([plain]);
});
