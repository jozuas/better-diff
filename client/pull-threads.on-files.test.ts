import { expect, test } from "vitest";

import type { ThreadPlace } from "../shared/pull-threads";
import { mergeBase } from "../test/merge-base";
import { pullThread } from "../test/pull-threads";
import type { CommentTarget } from "./comments";
import type { FileInto } from "./focus-into";
import { listedThreads, threadsOnFile, threadsOnFiles, visitableThreads } from "./pull-threads";
import type { Opens } from "./review-list";

const files: Opens = {
  modified: ["a.txt", "both.txt"],
  untracked: ["new.txt"],
  staged: ["both.txt", "staged.txt"],
  committed: ["a.txt", "both.txt", "clean.txt"],
  from: mergeBase.commit,
};

function inWorktree(on: string): CommentTarget {
  return { path: on, side: "new", line: 1 };
}

// The thread as it's listed where it's placed.
function listedOn(place: ThreadPlace) {
  return listedThreads([pullThread()], new Map([["t1", place]]), files)[0];
}

// Where a thread's on a file as a whole, at the path it has here, if it's here.
function onFile(at: string | null): ThreadPlace {
  return { kind: "nowhere", why: "file", path: at };
}

test.each<[string, FileInto | undefined]>([
  ["both.txt", { group: "modified", path: "both.txt" }],
  ["new.txt", { group: "untracked", path: "new.txt" }],
  ["staged.txt", { group: "staged", path: "staged.txt" }],
  ["clean.txt", { group: "committed", path: "clean.txt", shows: "commits" }],
  ["other.txt", undefined],
])(
  "a thread on %s as a whole opens the diff that a thread on a line of the worktree's would",
  (at, file) => {
    expect(listedOn(onFile(at))).toMatchObject({ path: at, target: undefined, file });
    expect(listedOn({ kind: "lines", on: [inWorktree(at)] })?.file).toStrictEqual(file);
  },
);

test("the threads on a file as a whole that's here show in its diffs, each once, in the order they're listed, and those on its lines, or on none, don't", () => {
  const places = {
    t1: { kind: "lines", on: [inWorktree("a.txt")] },
    t2: { kind: "nowhere", why: "gone", path: "a.txt" },
    t3: onFile("b.txt"),
    t4: onFile("a.txt"),
    t5: onFile(null),
    t6: onFile("other.txt"),
  } satisfies Record<string, ThreadPlace>;

  const listed = listedThreads(
    [...Object.keys(places), "t7"].map((id) => pullThread({ id })),
    new Map(Object.entries(places)),
    files,
  );

  expect(threadsOnFiles(listed)).toStrictEqual([
    { thread: pullThread({ id: "t4" }), place: places.t4, path: "a.txt" },
    { thread: pullThread({ id: "t3" }), place: places.t3, path: "b.txt" },
    { thread: pullThread({ id: "t6" }), place: places.t6, path: "other.txt" },
  ]);
});

test("keys visit a thread on a file as a whole before those on its lines", () => {
  const listed = listedThreads(
    [pullThread(), pullThread({ id: "t2" })],
    new Map<string, ThreadPlace>([
      ["t1", { kind: "lines", on: [inWorktree("a.txt")] }],
      ["t2", onFile("a.txt")],
    ]),
    files,
  );

  const file = { group: "modified", path: "a.txt" };

  expect(visitableThreads(listed)).toStrictEqual([
    { key: "thread:t2", file, at: { path: "a.txt", line: 0 } },
    { key: "thread:t1", file, at: { path: "a.txt", line: 1 } },
  ]);
});

test("a diff shows the threads on its file as a whole by the path the uncommitted changes have it at, or until that's read, by the one it's listed at", () => {
  const [old, now] = [
    { thread: pullThread(), place: onFile("old.txt"), path: "old.txt" },
    { thread: pullThread(), place: onFile("now.txt"), path: "now.txt" },
  ] as const;

  expect(threadsOnFile("old.txt", {}, [old, now])).toStrictEqual([old]);
  expect(threadsOnFile("old.txt", { review: { path: "now.txt" } }, [old, now])).toStrictEqual([
    now,
  ]);
  expect(threadsOnFile("old.txt", {})).toStrictEqual([]);
});
