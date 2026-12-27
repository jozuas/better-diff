import { expect, test } from "vitest";

import { pullRequest } from "../test/posting";
import { staysSaid, unresolvedSaid, withThreads } from "./resolved-said";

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
