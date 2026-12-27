import { expect, test, vi } from "vitest";

import { onLines, pullThread, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { BeingWritten } from "./being-written";
import { draftPlace } from "./draft-place";
import type { PlacedIn } from "./draft-place";
import type { FileInto } from "./focus-into";
import type { ListedThread } from "./pull-threads";

const target = { path: "a.txt", side: "new", line: 3 } as const;
const comment: BeingWritten = { target, id: undefined, where: "line" };
const reply: BeingWritten = { thread: "t1", id: undefined, said: "", where: "line" };
const commented: FileInto = { group: "modified", path: "a.txt" };
const replied: FileInto = { group: "committed", path: "b.txt" };

const thread: ListedThread = {
  ...onLines(pullThread(), target),
  path: "b.txt",
  target,
  file: replied,
};

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const read = { pullRequest, read: threadsRead(), failure: undefined };
const reading = { ...read, read: undefined };
const noneKept = { replies: [] };

// What shows what's being written, with that thread listed.
function placedIn(given: Partial<PlacedIn> = {}): PlacedIn {
  return {
    threads: { listed: [thread] },
    listed: { modified: ["a.txt"], untracked: [], staged: [], committed: ["b.txt"] },
    isReadingDiffs: false,
    fileOf: () => commented,
    onOpen: vi.fn<PlacedIn["onOpen"]>(),
    keys: { open: vi.fn<PlacedIn["keys"]["open"]>(), close: vi.fn<PlacedIn["keys"]["close"]>() },
    onPull: vi.fn<PlacedIn["onPull"]>(),
    ...given,
  };
}

test("a comment shows in the file whose diff has its line, and a reply in its thread's", () => {
  const { fileOf } = draftPlace(placedIn(), read, noneKept);

  expect([comment, reply].map(fileOf)).toStrictEqual([commented, replied]);
});

test("the review lists an edit of a comment, and the pull request's tab a reply to a thread, or one kept to a thread that's gone", () => {
  const edit: BeingWritten = { ...comment, id: 1 };
  const listed = draftPlace(placedIn(), read, noneKept);
  const gone = draftPlace(placedIn({ threads: { listed: [] } }), read, noneKept);
  const kept = { replies: [replyOf({ thread: "t1", pullRequest: read.read.url })] };
  const stray = draftPlace(placedIn({ threads: { listed: [] } }), read, kept);

  expect([comment, edit, reply].map(listed.listOf)).toStrictEqual([undefined, "review", "pull"]);
  expect([gone, stray].map(({ listOf }) => listOf(reply))).toStrictEqual([undefined, "pull"]);
  expect([listed, gone, stray].map(({ isInTab }) => isInTab("t1"))).toStrictEqual([
    true,
    false,
    true,
  ]);
});

test("a comment is still being read for as its diffs are, and a reply as the branch's pull request is", () => {
  const { isReading } = draftPlace(placedIn({ isReadingDiffs: true }), read, noneKept);
  const readingPull = draftPlace(placedIn(), reading, noneKept);
  const noPull = draftPlace(placedIn(), { ...reading, pullRequest: undefined }, noneKept);

  expect([comment, reply].map(isReading)).toStrictEqual([true, false]);
  expect([comment, reply].map(readingPull.isReading)).toStrictEqual([false, true]);
  expect([comment, reply].map(noPull.isReading)).toStrictEqual([false, false]);
});

test("the files the groups list are known once they're listed, and what opens them, and the review and the pull request, is as given", () => {
  const given = placedIn();
  const { isListed, onOpen, keys, onPull } = draftPlace(given, read, noneKept);

  expect(isListed).toBe(true);
  expect(draftPlace(placedIn({ listed: undefined }), read, noneKept).isListed).toBe(false);
  expect({ onOpen, keys, onPull }).toStrictEqual({
    onOpen: given.onOpen,
    keys: given.keys,
    onPull: given.onPull,
  });
});
