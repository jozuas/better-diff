import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread, ThreadPlace } from "../shared/pull-threads";
import { mergeBase } from "../test/merge-base";
import { onLines, pullThread, pullThreads, threadComment } from "../test/pull-threads";
import type { CommentTarget } from "./comments";
import type { FileInto } from "./focus-into";
import {
  foldedOf,
  holdsLinesOf,
  likelyFile,
  listedThreads,
  threadKey,
  threadsOnLines,
  unresolvedOf,
  visitableThreads,
} from "./pull-threads";
import type { Opens } from "./review-list";

const files: Opens = {
  modified: ["a.txt", "both.txt"],
  untracked: ["new.txt"],
  staged: ["both.txt", "staged.txt"],
  committed: ["a.txt", "both.txt", "clean.txt"],
  from: mergeBase.commit,
};

const path = fc.constantFrom("a.txt", "b.txt", "B.txt", "é.txt");

const target: fc.Arbitrary<CommentTarget> = fc
  .record({ path, line: fc.integer({ min: 1, max: 4 }) })
  .chain(({ path: on, line }) =>
    fc.constantFrom<CommentTarget>(
      { path: on, line, side: "new" },
      { path: on, line, side: "old" },
      { path: on, line, side: "old", base: mergeBase },
    ),
  );

const place: fc.Arbitrary<ThreadPlace> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant("lines" as const), on: fc.tuple(target) }),
  },
  fc.record({
    kind: fc.constant("nowhere" as const),
    why: fc.constantFrom("file" as const, "gone" as const, "noFile" as const),
    path: fc.option(path),
  }),
);

// Threads as GitHub gives them, and where each is here, but for some that aren't placed yet.
const placed = pullThreads.chain((threads) =>
  fc.record({
    threads: fc.constant(threads),
    places: fc.tuple(...threads.map(() => fc.option(place, { nil: undefined }))).map(
      (each) =>
        new Map(
          threads.flatMap(({ id }, at): [string, ThreadPlace][] => {
            const its = each[at];

            return its === undefined ? [] : [[id, its]];
          }),
        ),
    ),
  }),
);

type Listed = ReturnType<typeof listedThreads>;

// What a thread is listed by, before those it's listed before: its path, whether it's on the file as a
// whole, and its line, or that it has none, and when it was started.
function rankOf({ thread, place: its, path: on, target: at }: Listed[number]) {
  const why = its?.kind === "nowhere" ? its.why : undefined;

  return [
    on,
    why === "file" ? 0 : 1,
    at === undefined ? 1 : 0,
    at?.line ?? 0,
    thread.comments[0]?.written ?? 0,
  ];
}

// Whether the one rank comes no later than the other, by the first part they differ in.
function inTurn(one: readonly (string | number)[], other: readonly (string | number)[]): boolean {
  const at = one.findIndex((part, index) => part !== other[index]);

  return at === -1 || (one[at] ?? 0) < (other[at] ?? 0);
}

// Those of the threads listed right after one they should come before.
function outOfTurn(listed: Listed): Listed {
  return listed.filter((each, at) => {
    const before = listed[at - 1];

    return before !== undefined && !inTurn(rankOf(before), rankOf(each));
  });
}

test("every thread's listed once, by its file, by path, and by its line, those on the file as a whole before them, and those on none after, and on one line, in the order they were started", () => {
  fc.assert(
    fc.property(placed, ({ threads, places }) => {
      const listed = listedThreads(threads, places, files);

      expect(listed.map(({ thread }) => thread.id).toSorted()).toStrictEqual(
        threads.map(({ id }) => id).toSorted(),
      );
      expect(outOfTurn(listed)).toStrictEqual([]);
    }),
  );
});

// The thread as it's listed, placed on the lines, or as given.
function listedOn(on: ThreadPlace | CommentTarget[], opens: Opens | undefined = files) {
  const at: ThreadPlace = Array.isArray(on) ? { kind: "lines", on } : on;

  return listedThreads([pullThread()], new Map([["t1", at]]), opens)[0];
}

test("until it's read which file's diff shows a line being commented on, it's likely the one that would show a thread there, once the files are listed", () => {
  fc.assert(
    fc.property(target, (on) => {
      const file = likelyFile(on, files, true);

      expect(file).toStrictEqual(listedOn([on])?.file);
      expect(likelyFile(on, files, false)).toBeUndefined();
      expect(likelyFile(on, undefined, true)).toBeUndefined();
    }),
  );
});

const line = 3;

function inWorktree(on: string): CommentTarget {
  return { path: on, side: "new", line };
}

function inHead(on: string): CommentTarget {
  return { path: on, side: "old", line };
}

function inBase(on: string): CommentTarget {
  return { path: on, side: "old", line, base: mergeBase };
}

test.each<[string, CommentTarget[], FileInto | undefined]>([
  [
    "the worktree, of a file with unstaged changes",
    [inWorktree("both.txt")],
    { group: "modified", path: "both.txt" },
  ],
  [
    "the worktree, of an untracked file",
    [inWorktree("new.txt")],
    { group: "untracked", path: "new.txt" },
  ],
  [
    "the worktree, of a file staged whole",
    [inWorktree("staged.txt")],
    { group: "staged", path: "staged.txt" },
  ],
  [
    "the worktree, of a file only the branch changes",
    [inWorktree("clean.txt")],
    { group: "committed", path: "clean.txt", shows: "commits" },
  ],
  ["the worktree, of a file nothing changes", [inWorktree("other.txt")], undefined],
  [
    "HEAD alone, of a file with staged changes",
    [inHead("both.txt")],
    { group: "staged", path: "both.txt" },
  ],
  [
    "HEAD alone, of a file with unstaged changes",
    [inHead("a.txt")],
    { group: "modified", path: "a.txt" },
  ],
  [
    "HEAD alone, of a file only the branch changes",
    [inHead("clean.txt")],
    { group: "committed", path: "clean.txt", shows: "commits" },
  ],
  [
    "the merge base alone, of a file with uncommitted changes too",
    [inBase("a.txt")],
    { group: "committed", path: "a.txt", shows: "commits" },
  ],
  ["the merge base alone, of a file the branch leaves", [inBase("staged.txt")], undefined],
  [
    "the merge base and the worktree",
    [inBase("both.txt"), inHead("both.txt"), inWorktree("both.txt")],
    { group: "modified", path: "both.txt" },
  ],
])("a thread on a line of %s shows in the diff of the file that has it", (_, on, file) => {
  expect(listedOn(on)?.file).toStrictEqual(file);
});

test("a thread on a line of the merge base shows in no diff that goes from another commit, and none does while the files aren't listed", () => {
  expect(listedOn([inBase("a.txt")], { ...files, from: "9999ffff" })?.file).toBeUndefined();
  expect(listedOn([inBase("a.txt")], { ...files, from: null })?.file).toBeUndefined();
  expect(
    listedThreads(
      [pullThread()],
      new Map([["t1", { kind: "lines", on: [inWorktree("a.txt")] }]]),
    )[0]?.file,
  ).toBeUndefined();
});

test("a thread is listed at its line in the worktree, or else in HEAD, or else in the merge base, under the path its file has here, or where that isn't here, on GitHub", () => {
  const on = [inBase("a.txt"), inHead("a.txt"), inWorktree("a.txt")];

  expect(listedOn(on)?.target).toBe(on[2]);
  expect(listedOn(on.slice(0, 2))?.target).toBe(on[1]);
  expect(listedOn([inHead("renamed.txt")])?.path).toBe("renamed.txt");
  expect(listedOn({ kind: "nowhere", why: "gone", path: "renamed.txt" })).toMatchObject({
    path: "renamed.txt",
    target: undefined,
  });
  expect(listedOn({ kind: "nowhere", why: "noFile", path: null })?.path).toBe("a.txt");
});

test("the threads show under each of the lines they're on here, unresolved ones with lines shown for them, and resolved ones only where they're held", () => {
  const threads: PullThread[] = [
    pullThread(),
    pullThread({ id: "t2", isResolved: true }),
    pullThread({ id: "t3", isResolved: true }),
    pullThread({ id: "t4" }),
    pullThread({ id: "t5" }),
  ];

  const on = [inHead("a.txt"), inWorktree("a.txt")];

  const places = {
    t1: { kind: "lines", on },
    t2: { kind: "lines", on: [inBase("b.txt")] },
    t3: { kind: "lines", on: [inHead("c.txt")] },
    t4: { kind: "nowhere", why: "gone", path: "a.txt" },
  } satisfies Record<string, ThreadPlace>;

  const listed = listedThreads(threads, new Map(Object.entries(places)), files);

  const shown = threadsOnLines(listed, new Set(["t3"]));

  const { t1, t2, t3 } = places;
  const inCommits = undefined;

  expect(shown.map(({ thread, ...each }) => [thread.id, each])).toStrictEqual([
    ["t1", { place: t1, inCommits, target: on[1], holdsLines: true }],
    ["t1", { place: t1, inCommits, target: on[0], holdsLines: true }],
    ["t2", { place: t2, inCommits, target: inBase("b.txt"), holdsLines: false }],
    ["t3", { place: t3, inCommits, target: inHead("c.txt"), holdsLines: true }],
  ]);
  expect(["a.txt", "b.txt", "c.txt"].map((each) => holdsLinesOf(shown, each))).toStrictEqual([
    true,
    false,
    true,
  ]);
  expect(
    holdsLinesOf([{ ...onLines(pullThread(), inHead("a.txt")), holdsLines: false }], "a.txt"),
  ).toBe(false);
});

test("keys visit the threads that aren't resolved, each by its ID on GitHub, where a diff shows it", () => {
  const listed = listedThreads(
    [
      pullThread({ id: "t2", comments: [threadComment({ written: 1 })] }),
      pullThread(),
      pullThread({ id: "t3", isResolved: true }),
    ],
    new Map<string, ThreadPlace>([["t1", { kind: "lines", on: [inWorktree("a.txt")] }]]),
    files,
  );

  expect(visitableThreads(listed)).toStrictEqual([
    {
      key: "thread:t1",
      file: { group: "modified", path: "a.txt" },
      at: { path: "a.txt", line },
    },
    {
      key: "thread:t2",
      file: undefined,
      at: { path: "a.txt", line: Number.MAX_SAFE_INTEGER },
    },
  ]);
  expect(threadKey({ id: "t1" })).toBe("thread:t1");
  expect(unresolvedOf(listed).map(({ thread }) => thread.id)).toStrictEqual(["t1", "t2"]);
});

test("a thread GitHub hides all of isn't one that's still to resolve, nor that keys visit", () => {
  const listed = listedThreads(
    [pullThread({ comments: [threadComment({ hidden: "spam" })] })],
    new Map(),
  );

  expect([unresolvedOf(listed), visitableThreads(listed)]).toStrictEqual([[], []]);
});

test("a resolved thread is folded, but while a reply's pending to it, unless it was folded or unfolded by hand, and one that isn't resolved never is", () => {
  const listed = listedThreads(
    [
      ...["resolved", "replied", "unfolded", "folded"].map((id) =>
        pullThread({ id, isResolved: true }),
      ),
      pullThread({ id: "unresolved" }),
    ],
    new Map(),
  );

  const folds = new Map([
    ["unfolded", false],
    ["folded", true],
    ["unresolved", true],
  ]);

  expect(foldedOf(listed, folds, new Set(["replied", "folded"]))).toStrictEqual(
    new Set(["resolved", "folded"]),
  );
});
