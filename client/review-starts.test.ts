import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullReview } from "../test/pull-reviews";
import { threadsRead } from "../test/pull-threads";
import { reviewsKey, reviewsMade } from "./review-starts";
import type { PullKnown } from "./review-starts";

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const agent = { tree: "7777aaaa", sent: 2000 };
const toAgent = { how: "review", at: 2000, start: { tree: "7777aaaa" } };

// The viewer's own pull request, unless it's said not to be, with the viewer's review of it, and a later one
// of someone else's.
function reviewed(submitted: number, isOwn = true): PullKnown {
  return {
    asked: pullRequest,
    read: threadsRead({
      isOwn,
      viewer: "ada",
      base: "2222bbbb",
      head: "3333cccc",
      reviews: [
        pullReview({
          id: "PRR_2",
          author: "ada",
          verdict: "approved",
          submitted,
          commit: "5555eeee",
        }),
        pullReview({ author: "grace", verdict: "approved", submitted: 9000 }),
      ],
    }),
    failure: undefined,
  };
}

function onGitHub(at: number) {
  return {
    how: "approved",
    at,
    start: { review: "PRR_2", commit: "5555eeee", base: "2222bbbb", head: "3333cccc" },
  };
}

const failure = { kind: "unanswered", reason: "Offline" } as const;
const noPull: PullKnown = { asked: null, read: undefined, failure: undefined };
const unread: PullKnown = { ...noPull, asked: pullRequest };

test("what's changed since goes from the later of the last review sent to an agent and the viewer's last on GitHub", () => {
  expect([
    reviewsMade(agent, reviewed(1000)),
    reviewsMade(agent, reviewed(3000)),
    reviewsMade("none", reviewed(1000)),
    reviewsMade(agent, noPull),
    reviewsMade("none", noPull),
    reviewsMade(agent, { ...unread, read: threadsRead({ isOwn: true }) }),
  ]).toStrictEqual([
    [toAgent, onGitHub(1000)],
    [onGitHub(3000), toAgent],
    [onGitHub(1000)],
    [toAgent],
    [],
    [toAgent],
  ]);
});

// Where what's changed since goes from, as the reviews are made one after another: each takes the place
// of the one before, unless threads that an agent still has have been sent by then.
function replayed(made: readonly number[], sent: number): number | undefined {
  let start: number | undefined;

  for (const at of made.toSorted((one, other) => one - other)) {
    if (start === undefined || at <= sent) {
      start = at;
    }
  }

  return start;
}

const time = fc.integer({ min: 1, max: 6 });

const kept = fc.record(
  { tree: fc.constant("7777aaaa"), sent: time, of: fc.constant("threads" as const) },
  { requiredKeys: ["tree", "sent"] },
);

test("what's changed since goes from the last of what was sent to an agent and the viewer's review on GitHub, but while an agent has threads, from the last as those were sent", () => {
  fc.assert(
    fc.property(kept, time, time, (last, submitted, withAgents) => {
      const pull = reviewed(submitted);
      const made = reviewsMade(last, pull, withAgents);

      expect(made?.map(({ at }) => at)).toHaveLength(2);
      expect(made?.map(({ at }) => at)).toStrictEqual(
        expect.arrayContaining([last.sent, submitted]),
      );
      expect(made?.[0]?.at).toBe(replayed([last.sent, submitted], withAgents));
      expect(reviewsMade(last, pull)?.[0]?.at).toBe(Math.max(last.sent, submitted));
    }),
  );
});

test("what's changed since on someone else's pull request goes from the viewer's review on GitHub alone, whatever's been sent to an agent since, and whichever has threads", () => {
  expect([
    reviewsMade(agent, reviewed(1000, false)),
    reviewsMade({ ...agent, of: "threads" }, reviewed(3000, false), 500),
    reviewsMade("none", reviewed(1000, false)),
    reviewsMade(agent, { ...unread, read: threadsRead({ isOwn: false }) }),
  ]).toStrictEqual([[onGitHub(1000)], [onGitHub(3000)], [onGitHub(1000)], []]);
});

test("threads sent to an agent after its last review are told apart from that", () => {
  expect(reviewsMade({ ...agent, of: "threads" }, noPull)).toStrictEqual([
    { ...toAgent, how: "threads" },
  ]);
});

test("the reviews aren't known until it's known whether one was sent to an agent, or where none was, until the pull request is read, if there's one", () => {
  expect([
    reviewsMade(undefined, reviewed(1000)),
    reviewsMade("none", { ...unread, asked: undefined }),
    reviewsMade("none", unread),
  ]).toStrictEqual([undefined, undefined, undefined]);
  expect([
    reviewsMade(agent, unread),
    reviewsMade("none", { ...unread, failure }),
    reviewsMade("none", { ...unread, asked: { ...pullRequest, isGitHub: false } }),
  ]).toStrictEqual([[toAgent], [], []]);
});

test("reviews are told apart by which they are and when they were made, though the base has moved on since", () => {
  const made = {
    how: "approved",
    at: 1000,
    start: { review: "PRR_1", commit: "5555eeee", base: "a", head: "3333cccc" },
  } as const;

  const keys = [
    undefined,
    [],
    [made],
    [{ ...made, at: 1001 }],
    [{ ...made, how: "commented" as const }],
    [made, made],
  ].map(reviewsKey);

  expect(new Set(keys).size).toBe(keys.length);
  expect(reviewsKey([{ ...made, start: { ...made.start, base: "b" } }])).toBe(keys[2]);
});
