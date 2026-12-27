import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Reply } from "../shared/replies";
import { pullThread, pullThreads, threadComment } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { ListPlace } from "./list-focus";
import { listedThreads } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { replyKey } from "./replying";
import {
  afterResolved,
  isWhole,
  lineSaid,
  listingShown,
  resolvedLabel,
  showLabel,
  whereSaid,
} from "./thread-listing";
import type { FileThreads } from "./thread-listing";

const line = { path: "a.txt", side: "new", line: 3 } as const;

// Those of the replies that are to the thread.
function repliesTo(pending: readonly Reply[]) {
  return (thread: string) => pending.filter((reply) => reply.thread === thread);
}

// What the review lists of the threads and the replies.
function listingOf(listed: readonly ListedThread[], pending: readonly Reply[] = []) {
  return listingShown({ listed }, { pending, to: repliesTo(pending) }, false).listing;
}

// Threads, as the review lists them, and replies pending, each with an ID of its own, to those or to
// one that's gone.
const shown = fc.record({
  threads: pullThreads,
  replied: fc.array(fc.constantFrom("t1", "t2", "t3", "gone"), { maxLength: 6 }),
  showsResolved: fc.boolean(),
});

function threadsOf(files: readonly FileThreads[]): ListedThread[] {
  return files.flatMap(({ threads }) => threads);
}

test("the review lists each thread once, under its file, the resolved ones apart, and each reply once, after its thread, or apart where that's gone", () => {
  fc.assert(
    fc.property(shown, ({ threads, replied }) => {
      const pending = replied.map((thread, at) => replyOf({ id: at + 1, thread }));
      const listed = listedThreads(threads, new Map());
      const { unresolved, resolved, resolvedCount, strays } = listingOf(listed, pending);
      const files = [...unresolved, ...resolved];

      expect(threadsOf(files)).toStrictEqual(listed);
      expect(threadsOf(resolved)).toStrictEqual(listed.slice(listed.length - resolvedCount));
      expect(threadsOf(unresolved).every(({ thread }) => !thread.isResolved)).toBe(true);
      expect(files.every(({ path, threads: its }) => its.every((each) => each.path === path))).toBe(
        true,
      );
      expect(strays.length + threads.flatMap(({ id }) => repliesTo(pending)(id)).length).toBe(
        pending.length,
      );
    }),
  );
});

test("a file's threads are under it once among the unresolved ones, and once among the resolved ones", () => {
  fc.assert(
    fc.property(pullThreads, (threads) => {
      const { unresolved, resolved } = listingOf(listedThreads(threads, new Map()));

      for (const files of [unresolved, resolved]) {
        expect(new Set(files.map(({ path }) => path)).size).toBe(files.length);
      }
    }),
  );
});

// Two replies pending to the first of three threads, one to the second, and one to one that's gone.
function withReplies() {
  const pending = [
    replyOf({ id: 1, thread: "t1" }),
    replyOf({ id: 2, thread: "t2" }),
    replyOf({ id: 3, thread: "t1" }),
    replyOf({ id: 4, thread: "gone" }),
  ];

  return { pending, to: repliesTo(pending) };
}

test("keys go through all that the review lists of the pull request, each thread before its replies, and the resolved ones after what shows them, once they show", () => {
  const { places } = listingShown(
    {
      listed: listedThreads(
        [
          pullThread({ id: "t1" }),
          pullThread({ id: "t2", isResolved: true }),
          pullThread({ id: "t3", comments: [threadComment({ written: 1 })] }),
        ],
        new Map(),
      ),
    },
    withReplies(),
    true,
  );

  expect(places).toStrictEqual([
    "thread:t1",
    "reply:1",
    "reply:3",
    "thread:t3",
    "reply:4",
    "resolved",
    "thread:t2",
    "reply:2",
  ]);
});

test("keys go through no resolved threads until they show, nor to what shows them where there are none, and there's nothing outside the panel", () => {
  const listed = listedThreads(
    [pullThread(), pullThread({ id: "t2", isResolved: true })],
    new Map(),
  );

  expect(listingShown({ listed }, withReplies(), false).places).toStrictEqual([
    "thread:t1",
    "reply:1",
    "reply:3",
    "reply:4",
    "resolved",
  ]);
  expect(listingShown({ listed: listed.slice(0, 1) }, undefined, true).places).toStrictEqual([
    "thread:t1",
  ]);
  expect(listingShown(undefined, undefined, true)).toStrictEqual({
    listing: { unresolved: [], resolved: [], resolvedCount: 0, strays: [] },
    places: [],
  });
});

test("as a thread's resolved from the review, focus moves to what's after it, but for its own replies, or else before it", () => {
  const { to } = withReplies();
  const order: ListPlace[] = [7, "thread:t1", replyKey(1), replyKey(3), "thread:t3", "resolved"];

  expect(afterResolved(order, "t1", to)).toBe("thread:t3");
  expect(afterResolved(order.slice(0, 4), "t1", to)).toBe(7);
  expect(afterResolved(order.slice(1, 4), "t1", to)).toBe("message");
});

// The thread of a.txt as the review lists it, at the lines, or on none here, for why.
function listedAt(
  target: ListedThread["target"],
  why: Extract<ListedThread["place"], { kind: "nowhere" }>["why"] = "gone",
): ListedThread {
  const { position } = pullThread();

  return {
    thread: pullThread({ position: { ...position, text: "const a = 1;" } }),
    inCommits: undefined,
    path: "a.txt",
    place:
      target === undefined ? { kind: "nowhere", why, path: null } : { kind: "lines", on: [target] },
    target,
    file: undefined,
  };
}

test.each([
  ["file", "On the file"],
  ["gone", "Its line is gone"],
  ["noFile", "The file isn't here"],
  ["missing", "Its commit couldn't be fetched"],
  ["unread", "Its file couldn't be read"],
] as const)("a thread without a line here, as for %s, says why", (why, said) => {
  const listed = listedAt(undefined, why);

  expect([whereSaid(listed), lineSaid(listed)]).toStrictEqual([said, ""]);
});

test("a thread says its line's number here, and its text, where GitHub gives it, or the numbers of its lines", () => {
  const listed = listedAt(line);
  const { place } = listed;

  expect([whereSaid(listed), lineSaid(listed)]).toStrictEqual(["const a = 1;", "3"]);
  expect(showLabel(listed)).toBe("Show thread on line 3 of a.txt");
  expect(showLabel(listedAt({ ...line, start: { side: "new", line: 1 } }))).toBe(
    "Show thread on lines 1\u20133 of a.txt",
  );
  expect(whereSaid({ thread: pullThread(), place })).toBe("");
});

test("a thread says its text on GitHub alone until it's known where it is here", () => {
  const { thread, path } = listedAt(line);

  expect(whereSaid({ thread, place: undefined })).toBe("const a = 1;");
  expect(showLabel({ target: undefined, path })).toBe("Show thread on a.txt");
});

test("the review shows all of a thread that no diff here shows, but how it starts until it's known where it is", () => {
  const listed = listedAt(line);

  expect(isWhole(listed)).toBe(true);
  expect(isWhole({ ...listed, file: { group: "modified", path: "a.txt" } })).toBe(false);
  expect(isWhole({ ...listed, place: undefined })).toBe(false);
});

test("what shows the resolved threads says how many there are", () => {
  expect(resolvedLabel(3)).toBe("3 resolved");
});
