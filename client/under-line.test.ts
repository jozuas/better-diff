import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commentTarget, reviewComments } from "../test/comments";
import {
  onLines,
  pullThread,
  threadComment,
  threadsOnLines,
  underLines,
} from "../test/pull-threads";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import { versionOf } from "./numbering";
import { besideNew, linesHeld, startedAt, threadAt } from "./under-line";
import type { Thread, ThreadOnLines } from "./under-line";

// Whether the two are the same line of the same version of the same file.
function sameLine(one: CommentTarget, other: CommentTarget): boolean {
  return one.path === other.path && one.line === other.line && versionOf(one) === versionOf(other);
}

// The IDs of the threads on any of the targets, each once.
function idsOn(threads: readonly ThreadOnLines[], targets: readonly CommentTarget[]): string[] {
  const on = threads.filter(({ target }) => targets.some((each) => sameLine(each, target)));

  return [...new Set(on.map(({ thread }) => thread.id))].toSorted();
}

function idsIn(shown: Thread | undefined): string[] {
  return (shown?.pullThreads ?? []).map(({ thread }) => thread.id);
}

// When each of the threads that show was started.
function startsIn(shown: Thread | undefined): number[] {
  return (shown?.pullThreads ?? []).map(({ thread }) => thread.comments[0]?.written ?? -1);
}

function commentsIn(shown: Thread | undefined): readonly ReviewComment[] {
  return shown?.comments ?? [];
}

// The targets a line's comments are on: one, or two, as an unchanged line's are inline.
const targets = fc.array(commentTarget, { minLength: 1, maxLength: 2 });

// The targets, of which some thread is often on several, as one on an unchanged line is.
const threadsAndLine = fc.tuple(threadsOnLines, targets).chain(([threads, line]) =>
  fc.subarray(threads).map((some) => ({
    line,
    threads: [...threads, ...some.flatMap((each) => line.map((target) => ({ ...each, target })))],
  })),
);

test("under a line shows each of the pull request's threads on it, in any of the versions that have it, once, in the order they were started, and no other", () => {
  fc.assert(
    fc.property(threadsAndLine, ({ threads, line }) => {
      const shown = threadAt(underLines({ threads }), line);

      expect(idsIn(shown).toSorted()).toStrictEqual(idsOn(threads, line));
      expect(startsIn(shown)).toStrictEqual(startsIn(shown).toSorted((one, other) => one - other));
      expect(shown === undefined).toBe(idsOn(threads, line).length === 0);
    }),
  );
});

test("the comments pending on a line, and the one being written, show under it as they do without the pull request's threads", () => {
  const editing: fc.Arbitrary<Editing | undefined> = fc.option(
    fc.record({
      target: commentTarget,
      id: fc.constant(7),
      where: fc.constant("line" as const),
    }),
    { nil: undefined },
  );

  fc.assert(
    fc.property(threadsAndLine, reviewComments, editing, ({ threads, line }, comments, written) => {
      const shown = threadAt(underLines({ threads, comments, editing: written }), line);
      const alone = threadAt(underLines({ comments, editing: written }), line);

      expect(commentsIn(shown)).toStrictEqual(commentsIn(alone));
      expect(shown?.editing).toBe(alone?.editing);
    }),
  );
});

test("side by side, a thread on a line both sides have shows on the new side alone, and one on a line only one has, on that, and a pending comment where it did", () => {
  fc.assert(
    fc.property(threadsAndLine, reviewComments, targets, ({ threads, line }, comments, beside) => {
      const shown = underLines({ threads, comments });
      const old = threadAt(shown, line);
      const next = threadAt(shown, beside);
      const left = besideNew(old, next);

      expect([...idsIn(left), ...idsIn(next)].toSorted()).toStrictEqual(
        idsOn(threads, [...line, ...beside]),
      );
      expect(commentsIn(left)).toStrictEqual(commentsIn(old));
      expect(left === undefined).toBe(idsIn(left).length + commentsIn(old).length === 0);
    }),
  );
});

const target = { path: "a.txt", side: "new", line: 1 } as const;

test("where the new side shows nothing, the old side shows what it would, and nothing where nothing is on it", () => {
  const old = threadAt(underLines({ threads: [onLines(pullThread(), target)] }), [target]);

  const nothing = threadAt(underLines(), [target]);

  expect(besideNew(old, nothing)).toBe(old);
  expect(besideNew(nothing, old)).toBeUndefined();
});

test("a comment being written on the old side shows there, though a thread is on the line of both sides", () => {
  const written = { target: { ...target, side: "old" }, id: undefined, where: "line" } as const;

  const shown = underLines({
    threads: [onLines(pullThread(), target), onLines(pullThread(), written.target)],
    editing: written,
  });

  expect(besideNew(threadAt(shown, [written.target]), threadAt(shown, [target]))).toStrictEqual({
    pullThreads: [],
    comments: [],
    editing: written,
  });
});

test("an unchanged line shows for a comment pending on it, or being written, and for a thread that has it show, and for no other", () => {
  const resolved = { ...onLines(pullThread({ id: "t2" }), target), holdsLines: false };
  const editing = { target, id: undefined, where: "line" } as const;

  function held(shown: Parameters<typeof underLines>[0]): number {
    return linesHeld(threadAt(underLines(shown), [target]));
  }

  expect(held({})).toBe(0);
  expect(held({ threads: [resolved] })).toBe(0);
  expect(held({ threads: [resolved, onLines(pullThread(), target)] })).toBe(1);
  expect(held({ comments: [{ ...target, id: 1, body: "" }] })).toBe(1);
  expect(held({ editing })).toBe(1);
});

// The lines from the one with the number, on the side, up to the ninth.
function upToNine(line: number, side: "old" | "new" = "new"): CommentTarget {
  return { ...target, line: 9, start: { side, line } };
}

test("as many unchanged lines show for what's under the last of them as the one of those on the most is on, but for one that starts in another version", () => {
  const comments = [
    { ...upToNine(8), id: 1, body: "" },
    { ...upToNine(7), id: 2, body: "" },
  ];

  const threads = [onLines(pullThread(), upToNine(5))];
  const editing = { target: upToNine(3), id: undefined, where: "line" } as const;

  function held(shown: Parameters<typeof underLines>[0]): number {
    return linesHeld(threadAt(underLines(shown), [upToNine(9)]));
  }

  expect(held({ comments })).toBe(3);
  expect(held({ comments, threads })).toBe(5);
  expect(held({ comments, threads, editing })).toBe(7);
  expect(held({ comments: [{ ...upToNine(2, "old"), id: 1, body: "" }] })).toBe(1);
});

test("a thread started first shows first, though GitHub gives it after another", () => {
  const later = pullThread({ comments: [threadComment({ written: 2 }), threadComment()] });
  const first = pullThread({ id: "t2", comments: [threadComment({ written: 1 })] });

  expect(
    idsIn(
      threadAt(underLines({ threads: [later, first].map((each) => onLines(each, target)) }), [
        target,
      ]),
    ),
  ).toStrictEqual(["t2", "t1"]);
});

test("a thread started when its first comment was written, or where it has none, before any other", () => {
  const comments = [threadComment({ written: 3 }), threadComment({ written: 5 })];

  expect(startedAt(pullThread({ comments }))).toBe(3);
  expect(startedAt(pullThread({ comments: [] }))).toBe(0);
});
