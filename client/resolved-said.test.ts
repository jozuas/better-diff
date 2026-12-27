import { expect, test } from "vitest";

import type { ThreadChange, ThreadPlace } from "../shared/pull-threads";
import { pullRequest } from "../test/posting";
import { pullThread } from "../test/pull-threads";
import { onlyHereSaid, staysSaid, unresolvedSaid, withThreads } from "./resolved-said";

const { by: nobody } = { by: undefined };

test("what's asked and said of posting a review says how many threads it resolves, where it does any", () => {
  expect([0, 1, 2].map((count) => withThreads("resolve", count))).toStrictEqual([
    "",
    ", and resolve 1 thread",
    ", and resolve 2 threads",
  ]);
  expect(withThreads("resolved", 1)).toBe(", and resolved 1 thread");
});

test("which threads won't be resolved is said by who has written in them since", () => {
  expect(staysSaid([{ thread: "t1", by: nobody }])).toStrictEqual([]);
  expect(
    staysSaid([
      { thread: "t1", by: "grace" },
      { thread: "t2", by: "eve" },
      { thread: "t3", by: nobody },
      { thread: "t4", by: "grace" },
    ]),
  ).toStrictEqual([
    "2 threads won't be resolved: grace has written since",
    "1 thread won't be resolved: eve has written since",
  ]);
});

// A thread with the ID, on the line of the file, or on none there, which was changed by that.
function changed(id: string, by: ThreadChange["by"], path = "src/a.ts", line?: number) {
  const change: ThreadChange = { how: "changed", by, instead: [], was: [] };

  return {
    thread: pullThread({ id }),
    place: { kind: "lines" as const, on: [], change },
    path,
    target: line === undefined ? undefined : { path, side: "new" as const, line },
  };
}

// What's said of the replies to the threads with the IDs, of those given.
function onlyHere(threads: Parameters<typeof onlyHereSaid>[1], ...ids: string[]): string[] {
  return onlyHereSaid(
    ids.map((thread) => ({ thread })),
    threads,
  );
}

test("which of the threads that are answered are changed only here is said by where they are, and what to do first", () => {
  const { thread, ...at } = changed("t4", null);

  const threads = [
    changed("t1", "uncommitted", "src/a.ts", 14),
    changed("t2", "unpushed", "src/b.ts", 29),
    changed("t3", "unpulled"),
    { ...at, thread },
    { ...at, thread: pullThread({ id: "t5" }), place: { kind: "lines" as const, on: [] } },
    { ...at, thread: pullThread({ id: "t6" }), place: undefined },
  ];

  expect(onlyHere(threads, "t3", "t4", "t5", "t6", "t7")).toStrictEqual([]);
  expect(onlyHere(threads, "t1")).toStrictEqual([
    "a.ts:14 is changed only here: commit and push first",
  ]);
  expect(onlyHere(threads, "t2", "t4")).toStrictEqual(["b.ts:29 is changed only here: push first"]);
  expect(onlyHere(threads, "t2", "t1", "t2")).toStrictEqual([
    "a.ts:14 and b.ts:29 are changed only here: commit and push first",
  ]);
});

test("three threads that are changed only here are named, and of more, how many there are is said, and two on a line as one", () => {
  const threads = [1, 1, 2, 3, 4].map((line, at) =>
    changed(`t${at}`, "unpushed", "src/a.ts", line),
  );

  expect(onlyHere(threads, "t0", "t1")).toStrictEqual(["a.ts:1 is changed only here: push first"]);
  expect(onlyHere(threads, "t0", "t1", "t2", "t3")).toStrictEqual([
    "a.ts:1, a.ts:2 and a.ts:3 are changed only here: push first",
  ]);
  expect(onlyHere(threads, "t0", "t1", "t2", "t3", "t4")).toStrictEqual([
    "5 threads you're answering are changed only here: push first",
  ]);
});

test("a thread whose file has changed only here since it was sent is said to be changed there, as one whose lines have", () => {
  const { place: _, ...thread } = changed("t1", null, "a.txt");

  const places: ThreadPlace[] = [
    { kind: "lines", on: [], file: "uncommitted" },
    { kind: "nowhere", why: "file", path: "a.txt", file: "unpushed" },
  ];

  expect(places.map((place) => onlyHere([{ ...thread, place }], "t1"))).toStrictEqual([
    ["a.txt is changed only here: commit and push first"],
    ["a.txt is changed only here: push first"],
  ]);
});

test("which threads weren't resolved is said by why, as someone else has it, or GitHub, where it refused", () => {
  expect(unresolvedSaid([], pullRequest)).toStrictEqual([]);
  expect(
    unresolvedSaid(
      [
        { thread: "t1", why: { kind: "written", by: "grace" } },
        { thread: "t2", why: { kind: "refused", reason: "Not yours." } },
        { thread: "t3", why: { kind: "written", by: "grace" } },
        { thread: "t4", why: { kind: "failed", reason: "gh: HTTP 502" } },
        { thread: "t5", why: { kind: "written", by: null } },
        { thread: "t6", why: { kind: "signedOut" } },
      ],
      pullRequest,
    ),
  ).toStrictEqual([
    "2 threads weren't resolved: grace has written since.",
    "1 thread wasn't resolved: Not yours.",
    "1 thread wasn't resolved: GitHub had an error.",
    "1 thread wasn't resolved: ghost has written since.",
    "1 thread wasn't resolved: Signed out of github.com.",
  ]);
});
