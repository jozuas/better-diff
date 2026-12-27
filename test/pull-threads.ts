import * as fc from "fast-check";

import type { CommentTarget, ReviewComment } from "../client/comments";
import { pullThreadsOf, threadsOf } from "../client/under-line";
import type { FileComments, ThreadOnLines } from "../client/under-line";
import type { PullThread, ThreadComment, ThreadsRead } from "../shared/pull-threads";
import { commentBody, commentTarget } from "./comments";
import { filePath } from "./file-names";

// A comment of a thread, by ada, that says something, but for what's given.
export function threadComment(given: Partial<ThreadComment> = {}): ThreadComment {
  return {
    id: "c1",
    author: "ada",
    body: "Why?",
    written: 0,
    url: "https://github.com/octo/sample/pull/12#discussion_r1",
    hidden: null,
    ...given,
  };
}

// An unresolved thread of one comment on the first line of a.txt, which the viewer can reply to and
// resolve, but for what's given.
export function pullThread(given: Partial<PullThread> = {}): PullThread {
  return {
    id: "t1",
    position: {
      path: "a.txt",
      isFile: false,
      side: "RIGHT",
      now: { line: 1, start: null },
      made: null,
      text: null,
    },
    hunk: "@@ -1 +1 @@\n-a\n+b",
    isOutdated: false,
    isResolved: false,
    resolvedBy: null,
    comments: [threadComment()],
    canReply: true,
    canResolve: true,
    ...given,
  };
}

// An open pull request of octo's, as read with a thread, and no review, by ada, whose own it isn't, but
// for what's given.
export function threadsRead(given: Partial<ThreadsRead> = {}): ThreadsRead {
  return {
    kind: "read",
    viewer: "ada",
    url: "https://github.com/octo/sample/pull/12",
    title: "Fix the login",
    author: "octo",
    state: "open",
    isDraft: false,
    isLocked: false,
    canWrite: false,
    body: "",
    opened: 0,
    head: "1111aaaa",
    base: "2222bbbb",
    into: "main",
    isOwn: false,
    alsoOpen: [],
    pending: null,
    unfetched: null,
    threads: [pullThread()],
    reviews: [],
    ...given,
  };
}

const login = fc.constantFrom("ada", "grace", "ghost-writer");

const comment: fc.Arbitrary<ThreadComment> = fc.record({
  id: fc.string({ unit: "grapheme", minLength: 1, maxLength: 4 }),
  author: fc.option(login),
  body: commentBody,
  // Few, so that threads are often started at once.
  written: fc.integer({ min: 0, max: 3 }),
  url: fc.webUrl(),
  hidden: fc.option(fc.constantFrom("spam", "off-topic")),
});

// Any thread, of one of few files, or of any, each with one of a few IDs.
const anyThread: fc.Arbitrary<PullThread> = fc
  .record({
    id: fc.constantFrom("t1", "t2", "t3", "t4", "t5", "t6"),
    path: fc.oneof(fc.constantFrom("a.txt", "b.txt"), filePath),
    line: fc.integer({ min: 1, max: 4 }),
    isResolved: fc.boolean(),
    isOutdated: fc.boolean(),
    resolvedBy: fc.option(login),
    comments: fc.array(comment, { minLength: 1, maxLength: 3 }),
    canReply: fc.boolean(),
    canResolve: fc.boolean(),
  })
  .map(({ path, line, ...given }) =>
    pullThread({
      ...given,
      position: { ...pullThread().position, path, now: { line, start: null } },
    }),
  );

// Threads, each with an ID of its own, as GitHub gives them.
export const pullThreads = fc.uniqueArray(anyThread, { selector: ({ id }) => id, maxLength: 6 });

// Threads on lines here, each on some lines of a few, as an unchanged line is one in each version,
// whose lines show for it or not.
export const threadsOnLines: fc.Arbitrary<ThreadOnLines[]> = pullThreads.chain((threads) =>
  fc
    .tuple(
      ...threads.map((thread) =>
        fc
          .record({
            targets: fc.array(commentTarget, { minLength: 1, maxLength: 3 }),
            holdsLines: fc.boolean(),
          })
          .map(({ targets, holdsLines }) =>
            targets.map((target) => ({
              thread,
              place: { kind: "lines" as const, on: targets },
              inCommits: undefined,
              target,
              holdsLines,
            })),
          ),
      ),
    )
    .map((each) => each.flat()),
);

// The thread on the lines, which show for it.
export function onLines(thread: PullThread, target: CommentTarget): ThreadOnLines {
  return {
    thread,
    place: { kind: "lines", on: [target] },
    inCommits: undefined,
    target,
    holdsLines: true,
  };
}

// What shows under the lines of a file's diffs, of what's given: nothing, but for that.
export function underLines({
  threads = [],
  comments = [],
  editing,
}: {
  threads?: readonly ThreadOnLines[];
  comments?: readonly ReviewComment[];
  editing?: FileComments["editing"];
} = {}): FileComments {
  return { pullThreads: pullThreadsOf(threads), threads: threadsOf(comments), editing };
}
