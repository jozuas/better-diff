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

const reply: BeingWritten = {
  pullRequest: "https://github.com/octo/sample/pull/12",
  thread: "t1",
  id: undefined,
  said: "",
  where: "line",
};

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
    writing: undefined,
    comments: [],
    onOpen: vi.fn<PlacedIn["onOpen"]>(),
    keys: { close: vi.fn<PlacedIn["keys"]["close"]>() },
    onPull: vi.fn<PlacedIn["onPull"]>(),
    ...given,
  };
}

test("a comment shows in the file whose diff has its line, and a reply in its thread's", () => {
  const { fileOf } = draftPlace(placedIn(), read, noneKept);

  expect([comment, reply].map(fileOf)).toStrictEqual([commented, replied]);
});

test("what's being written, a comment, a thread listed and a reply kept are placed by their keys", () => {
  const kept = { replies: [replyOf({ id: 7, thread: "t9" })] };
  const why = { ...target, id: 2, body: "Why?" };
  const given = placedIn({ writing: reply, comments: [why] });
  const { placedOf } = draftPlace(given, read, kept);
  const { unread } = { unread: undefined };
  const beforeRead = draftPlace(given, read, unread);

  expect((["draft", 2, "thread:t1", "reply:7"] as const).map(placedOf)).toStrictEqual([
    reply,
    { target: why, where: "line" },
    { thread: "t1", where: "line" },
    { thread: "t9", where: "line" },
  ]);
  expect(beforeRead.placedOf("reply:7")).toBeUndefined();
});

test("what's open shows a file's diff while its group lists it, or what's selected in Commits does", () => {
  const { lists } = draftPlace(placedIn(), read, noneKept);
  const { nothing } = { nothing: undefined };
  const listed = { modified: ["a.txt"], untracked: [], staged: ["c.txt"], committed: ["b.txt"] };
  const now = { selected: "newOnBase", files: ["a.txt"], between: undefined } as const;
  const narrowed = draftPlace(placedIn({ listed: { ...listed, now } }), read, noneKept);
  const unlisted = draftPlace(placedIn({ listed: undefined }), read, noneKept);
  const modified = { group: "modified" } as const;
  const committed = { group: "committed" } as const;

  expect([
    lists(modified, "a.txt"),
    lists({ ...modified, path: "a.txt" }, "a.txt"),
    lists(committed, "b.txt"),
    narrowed.lists(committed, "a.txt"),
    narrowed.lists({ group: "staged" }, "c.txt"),
  ]).toStrictEqual([true, true, true, true, true]);
  expect([
    lists(modified, "b.txt"),
    lists({ ...modified, path: "c.txt" }, "a.txt"),
    lists(nothing, "a.txt"),
    narrowed.lists(committed, "b.txt"),
    unlisted.lists(modified, "a.txt"),
  ]).toStrictEqual([false, false, false, false, false]);
});

test("the pull request's tab lists a thread it has, and one that's gone while a reply's kept to it, and none until it's read", () => {
  const listed = draftPlace(placedIn(), read, noneKept);
  const gone = draftPlace(placedIn({ threads: { listed: [] } }), read, noneKept);
  const kept = { replies: [replyOf({ thread: "t1", pullRequest: read.read.url })] };
  const stray = draftPlace(placedIn({ threads: { listed: [] } }), read, kept);
  const unread = draftPlace(placedIn({ threads: { listed: [] } }), reading, kept);

  expect([listed, gone, stray, unread].map(({ isInTab }) => isInTab("t1"))).toStrictEqual([
    true,
    false,
    true,
    false,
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
