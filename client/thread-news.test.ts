import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { SeenThread } from "../shared/review";
import { pullReviews } from "../test/pull-reviews";
import { pullThread, pullThreads, threadComment, threadsRead } from "../test/pull-threads";
import type { Answered } from "./answered";
import { listedThreads } from "./pull-threads";
import { freshIn, newsOf, newsShown, seenOn } from "./thread-news";
import { isNew, isUnanswered, isWaiting, lastWordOf } from "./thread-turns";

const reads = fc
  .record({ threads: pullThreads, reviews: pullReviews, isOwn: fc.boolean() })
  .map((given) => threadsRead(given));

// The threads there's something new in, whatever the viewer's been on.
function unseen(read: ThreadsRead): PullThread[] {
  const lastWord = lastWordOf(read);

  return read.threads.filter(
    (thread) => isNew(thread, read.viewer, lastWord) || isUnanswered(thread, read.viewer),
  );
}

// What's kept of the thread as the viewer goes to it, if anything.
function keptOf(id: string, read: ThreadsRead): SeenThread[] {
  return [seenOn(id, read, [])].filter((each) => each !== undefined);
}

// The IDs of those that are resolved, and don't wait for the viewer.
function over(read: ThreadsRead): string[] {
  return read.threads
    .filter((thread) => thread.isResolved && !isWaiting(thread, read))
    .map(({ id }) => id);
}

// One of ada's that grace resolved without a word.
const silent = pullThread({ id: "silent", isResolved: true, resolvedBy: "grace" });

// One grace resolved with one, after ada's last word on the pull request.
const answered = pullThread({
  id: "answered",
  isResolved: true,
  resolvedBy: "grace",
  comments: [threadComment(), threadComment({ id: "c2", author: "grace", written: 1 })],
});

// One grace wrote in since, that waits for ada, though bob resolved it.
const waiting = { ...answered, id: "waiting", resolvedBy: "bob" };

// One ada resolved, that bob wrote in after grace.
const resolvedByAda = pullThread({
  isResolved: true,
  resolvedBy: "ada",
  comments: [threadComment({ author: "grace" }), threadComment({ id: "c2", author: "bob" })],
});

const all = threadsRead({ threads: [silent, answered, waiting] });

const none: Answered = new Map();

const seenAll = [
  { thread: "silent", last: "c1" },
  { thread: "answered", last: "c2" },
  { thread: "waiting", last: "c2" },
];

test("there's something new in a thread someone else has written in since the viewer's last word, or resolved without one, until the viewer's been on it, where that's all there is to do", () => {
  expect(newsOf(all, [])).toStrictEqual(new Set(["silent", "answered", "waiting"]));
  expect(newsOf(all, seenAll)).toStrictEqual(new Set(["waiting"]));
  expect(newsOf(undefined, [])).toStrictEqual(new Set());
});

test("there's nothing new in a thread the viewer has answered in a reply that's pending", () => {
  const pending = new Map([["waiting", 1]]);

  expect(newsOf(all, [], pending)).toStrictEqual(new Set(["silent", "answered"]));
  expect(newsShown(all, seenAll, pending, [])).toStrictEqual(new Set());
});

test("a thread the viewer's been on is new again once someone's written in it since, and no other is for it", () => {
  const later = [
    { thread: "silent", last: "c0" },
    { thread: "other", last: "c2" },
  ];

  expect(newsOf(all, later)).toStrictEqual(new Set(["silent", "answered", "waiting"]));
});

test("there's something new in a thread the viewer resolved here once someone else has written in it since, though the viewer's never written themselves, until they've answered", () => {
  const read = threadsRead({ threads: [resolvedByAda] });
  const written = [{ thread: resolvedByAda.id, last: "c1" }];

  expect(newsOf(read, [{ thread: resolvedByAda.id, last: "c2" }])).toStrictEqual(new Set());
  expect(newsOf(read, written)).toStrictEqual(new Set([resolvedByAda.id]));
  expect(seenOn(resolvedByAda.id, read, written)).toBeUndefined();
  expect(newsOf(read, written, new Map([[resolvedByAda.id, 1]]))).toStrictEqual(new Set());
});

test("there's something new in a thread the viewer resolved on GitHub's page that someone else has written in, until the viewer's been on it", () => {
  const read = threadsRead({ threads: [resolvedByAda] });

  expect(newsOf(read, [])).toStrictEqual(new Set([resolvedByAda.id]));
  expect(seenOn(resolvedByAda.id, read, [])).toStrictEqual({
    thread: resolvedByAda.id,
    last: "c2",
  });
});

test("until the viewer's been on any, what's new is what's been written since their last word, and what's been resolved without one", () => {
  fc.assert(
    fc.property(reads, (read) => {
      expect([...newsOf(read, [])]).toStrictEqual(unseen(read).map(({ id }) => id));
    }),
  );
});

test("what's kept of a thread the viewer goes to takes away what's new in it, and is kept once, and nothing is of one that waits for them, or isn't resolved", () => {
  fc.assert(
    fc.property(reads, (read) => {
      const before = newsOf(read, []);

      for (const { id } of read.threads) {
        const kept = keptOf(id, read);

        expect([...newsOf(read, kept)]).toStrictEqual(
          [...before].filter((each) => kept.every(({ thread }) => thread !== each)),
        );
        expect(seenOn(id, read, kept)).toBeUndefined();
      }

      expect(
        read.threads.flatMap(({ id }) => keptOf(id, read)).map(({ thread }) => thread),
      ).toStrictEqual(over(read).filter((id) => before.has(id)));
    }),
  );
});

test("nothing's kept while focus is on no thread, or one that isn't there, or before they're read", () => {
  expect(
    [seenOn(undefined, all, []), seenOn("gone", all, []), seenOn("silent", undefined, [])].filter(
      (each) => each !== undefined,
    ),
  ).toStrictEqual([]);
  expect(seenOn("answered", all, [])).toStrictEqual({ thread: "answered", last: "c2" });
});

test("a thread that's held as new stays new, though the viewer's been on it, and no other does", () => {
  const held = { id: "silent", section: "resolved" as const, isNew: true };
  const other = { id: "answered", section: "resolved" as const, isNew: false };

  expect(newsShown(all, seenAll, none, [other, held])).toStrictEqual(
    new Set(["silent", "waiting"]),
  );
  expect(newsShown(all, seenAll, none, [{ ...held, isNew: false }])).toStrictEqual(
    new Set(["waiting"]),
  );
  expect(newsShown(all, seenAll, none, [])).toStrictEqual(new Set(["waiting"]));
});

test("only the resolved ones' heading says how many of them there's something new in", () => {
  const listed = listedThreads([silent, answered, waiting], new Map());
  const news = new Set(["silent", "waiting", "gone"]);

  expect(freshIn("resolved", listed, news)).toBe(2);
  expect(freshIn("waiting", listed, news)).toBe(0);
});
