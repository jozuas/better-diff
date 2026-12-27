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

// A thread with the ID, whose lines were changed by that.
function changed(id: string, by: ThreadChange["by"]) {
  const change: ThreadChange = { how: "changed", by, instead: [], was: [] };

  return { thread: pullThread({ id }), place: { kind: "lines" as const, on: [], change } };
}

test("which of the threads that are resolved are changed only here is said, and what to do first", () => {
  const threads = [
    changed("t1", "uncommitted"),
    changed("t2", "unpushed"),
    changed("t3", "unpulled"),
    { thread: pullThread({ id: "t4" }), place: { kind: "lines" as const, on: [] } },
    {
      thread: pullThread({ id: "t5" }),
      place: { kind: "nowhere" as const, why: "gone" as const, path: null },
    },
    { thread: pullThread({ id: "t6" }), place: undefined },
  ];

  function said(...ids: string[]): string[] {
    return onlyHereSaid(
      ids.map((thread) => ({ thread, by: nobody })),
      threads,
    );
  }

  expect(said("t3", "t4", "t5", "t6", "t7")).toStrictEqual([]);
  expect(said("t1")).toStrictEqual([
    "1 thread you're resolving is changed only here: commit and push first",
  ]);
  expect(said("t2", "t4")).toStrictEqual([
    "1 thread you're resolving is changed only here: push first",
  ]);
  expect(said("t2", "t1")).toStrictEqual([
    "2 threads you're resolving are changed only here: commit and push first",
  ]);
  expect(onlyHereSaid([{ thread: "t1", by: "grace" }], threads)).toStrictEqual([]);
});

test("a thread whose file has changed only here since it was sent is said to be changed there, as one whose lines have", () => {
  const { thread } = changed("t1", null);
  const resolving = [{ thread: "t1", by: nobody }];

  const places: ThreadPlace[] = [
    { kind: "lines", on: [], file: "uncommitted" },
    { kind: "nowhere", why: "file", path: "a.txt", file: "unpushed" },
  ];

  expect(places.map((place) => onlyHereSaid(resolving, [{ thread, place }]))).toStrictEqual([
    ["1 thread you're resolving is changed only here: commit and push first"],
    ["1 thread you're resolving is changed only here: push first"],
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
