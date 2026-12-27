import { QueryClient, skipToken } from "@tanstack/react-query";
import { expect, test } from "vitest";

import type { PullApart } from "../shared/pull-apart";
import { reviewSent } from "../test/compared";
import {
  apartQuery,
  apartText,
  behindAdvice,
  behindSaid,
  behindText,
  emptyText,
  isBehind,
  isUnfetched,
  missingText,
  uncommittedFiles,
  uncommittedText,
  unpushedText,
} from "./pull-apart";
import { commitsOf } from "./refresh";

const read = { head: "1111aaaa", base: "2222bbbb", unfetched: null };

type Ask = Parameters<typeof apartQuery>[2];

const twoAhead = {
  apart: { behind: 1, ahead: 2 },
  at: { here: "4444dddd", pushed: null },
};

async function answers(): ReturnType<Ask> {
  const answer = await Promise.resolve(twoAhead);

  return answer;
}

test("how far apart HEAD and the pull request's branch are is asked of their commits, with which here that's by", async () => {
  const asked: Parameters<Ask>[0][] = [];

  const query = apartQuery("/work", read, async (input) => {
    asked.push(input);

    const answer = await answers();

    return answer;
  });

  await expect(new QueryClient().fetchQuery(query)).resolves.toStrictEqual(twoAhead);
  expect(asked).toStrictEqual([{ directory: "/work", head: "1111aaaa", base: "2222bbbb" }]);
});

test("nothing is asked until the pull request is read", () => {
  expect(apartQuery("/work", undefined, answers).queryFn).toBe(skipToken);
});

test("it's asked again as the commits change, and as either branch's commit does, or whether it could be fetched", () => {
  const keys = [
    apartQuery("/work", read, answers),
    apartQuery("/work", undefined, answers),
    apartQuery("/work", { ...read, head: "3333cccc" }, answers),
    apartQuery("/work", { ...read, base: "3333cccc" }, answers),
    apartQuery("/work", { ...read, unfetched: "Offline" }, answers),
    apartQuery("/other", read, answers),
  ].map(({ queryKey }) => queryKey);

  expect(new Set(keys.map((key) => JSON.stringify(key))).size).toBe(keys.length);
  expect(keys[0]?.slice(0, 3)).toStrictEqual([...commitsOf("/work"), "pull request apart"]);
});

test("the panel says how many commits on GitHub aren't here, and how many here aren't pushed, while there are any", () => {
  const known: (PullApart | null | undefined)[] = [
    undefined,
    null,
    { behind: 0, ahead: 0 },
    { behind: 1, ahead: 0 },
    { behind: 2, ahead: 0 },
    { behind: 0, ahead: 1 },
    { behind: 0, ahead: 2 },
    { behind: 1, ahead: 2 },
  ];

  expect(
    known.map((apart) => [behindText(apart), unpushedText(apart), apartText(apart, false)]),
  ).toStrictEqual([
    [undefined, undefined, undefined],
    ["Commits on GitHub aren't here yet", undefined, "Commits on GitHub aren't here yet"],
    [undefined, undefined, undefined],
    ["1 commit on GitHub isn't here yet", undefined, "1 commit on GitHub isn't here yet"],
    ["2 commits on GitHub aren't here yet", undefined, "2 commits on GitHub aren't here yet"],
    [undefined, "1 commit isn't pushed yet", undefined],
    [undefined, "2 commits aren't pushed yet", undefined],
    [
      "1 commit on GitHub isn't here yet",
      "2 commits aren't pushed yet",
      "1 commit on GitHub isn't here yet \u00B7 2 commits aren't pushed yet",
    ],
  ]);
});

test("how many files aren't committed is said while any aren't, each once however many groups list it", () => {
  const { unread } = { unread: undefined };
  const none = { modified: [], untracked: [], staged: [], committed: ["a.txt"] };

  expect(
    [
      unread,
      none,
      { ...none, modified: ["a.txt"], staged: ["a.txt"] },
      { ...none, modified: ["a.txt"], untracked: ["b.txt"], staged: ["a.txt", "c.txt"] },
    ].map((listed) => uncommittedText(uncommittedFiles(listed))),
  ).toStrictEqual([undefined, undefined, "1 file isn't committed", "3 files aren't committed"]);
});

test("commits that aren't here are yet to be fetched while the remote's branch here isn't where the pull request's is, if there's one", () => {
  const behind = { behind: 1, ahead: 0 };
  const same = { behind: 0, ahead: 0 };

  expect([
    isUnfetched(behind, { pushed: "4444dddd" }, "1111aaaa"),
    isUnfetched(null, { pushed: "4444dddd" }, "1111aaaa"),
    isUnfetched(behind, { pushed: "1111aaaa" }, "1111aaaa"),
    isUnfetched(behind, { pushed: null }, "1111aaaa"),
    isUnfetched(behind, undefined, "1111aaaa"),
    isUnfetched(same, { pushed: "4444dddd" }, "1111aaaa"),
    isUnfetched(undefined, { pushed: "4444dddd" }, "1111aaaa"),
  ]).toStrictEqual([true, true, false, false, false, false, false]);
});

test("what's said to be done about commits that aren't here is to pull, and until they're fetched, how that can be done", () => {
  const one = { behind: 1, ahead: 0 };
  const two = { behind: 2, ahead: 0 };

  expect([one, two, null].map((apart) => behindAdvice(apart, false))).toStrictEqual([
    { advice: "Pull the branch to see what it changes." },
    { advice: "Pull the branch to see what they change." },
    { advice: "Pull the branch to see what they change." },
  ]);
  expect([one, two, null].map((apart) => behindAdvice(apart, true))).toStrictEqual(
    ["it", "them", "them"].map((them) => ({
      advice: `Paseo hasn't fetched ${them} yet. Pull in Paseo once it has, or run:`,
      command: "git pull",
    })),
  );
});

test("which commits aren't here is said shorter among other things, and shorter still at the end of a row", () => {
  const known: (PullApart | null | undefined)[] = [
    undefined,
    { behind: 0, ahead: 1 },
    null,
    { behind: 1, ahead: 0 },
    { behind: 2, ahead: 1 },
  ];

  expect(
    known.map((apart) => [isBehind(apart), behindSaid(apart), missingText(apart)]),
  ).toStrictEqual([
    [false, undefined, undefined],
    [false, undefined, undefined],
    [true, "Commits on GitHub aren't here", "Commits not here"],
    [true, "1 commit on GitHub isn't here", "1 commit not here"],
    [true, "2 commits on GitHub aren't here", "2 commits not here"],
  ]);
});

test("which commits aren't here isn't said again under a row that says it, but for where some here aren't pushed either", () => {
  const known = [undefined, { behind: 0, ahead: 1 }, { behind: 2, ahead: 0 }, null];

  expect(known.map((apart) => apartText(apart, true))).toStrictEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(apartText({ behind: 2, ahead: 1 }, true)).toBe(
    "2 commits on GitHub aren't here yet \u00B7 1 commit isn't pushed yet",
  );
});

test("where nothing has changed since the last review, the view says while there are commits on GitHub that aren't here", () => {
  const sinceReview = { empty: "No changes since the last review", reviewed: reviewSent };
  const ofBranch = { empty: "No commits", reviewed: undefined };

  expect(emptyText(sinceReview, { behind: 2, ahead: 0 })).toBe(
    "No changes since the last review \u00B7 2 commits on GitHub aren't here yet",
  );
  expect(emptyText(sinceReview, { behind: 0, ahead: 1 })).toBe("No changes since the last review");
  expect(emptyText(ofBranch, { behind: 2, ahead: 0 })).toBe("No commits");
});
