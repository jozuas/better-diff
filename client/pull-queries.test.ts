import { QueryClient, keepPreviousData } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ThreadPlace, ThreadsRead } from "../shared/pull-threads";
import { mergeBase } from "../test/merge-base";
import { pullThread, threadsRead } from "../test/pull-threads";
import {
  headOf,
  inCommitsQuery,
  onGitHub,
  placesQuery,
  rereads,
  threadsQuery,
} from "./pull-queries";

const directory = "/repository";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const read = threadsRead();

type Ask = Parameters<typeof threadsQuery>[3];

type AskLast = Parameters<typeof threadsQuery>[4];

type AskPlaces = Parameters<typeof placesQuery>[3];

type PlacedBy = Parameters<typeof placesQuery>[2];

type AskBetween = Parameters<typeof inCommitsQuery>[4];

async function neverRead(): ReturnType<AskLast> {
  await Promise.resolve();

  return { last: null };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

// What the query's answered, each of as many times it's asked in turn, from the client, each a
// second after the last.
async function answers(client: QueryClient, ask: Ask, times: number): Promise<unknown[]> {
  if (times === 0) {
    return [];
  }

  const answer = await client.fetchQuery({
    ...threadsQuery(directory, pullRequest, true, ask, neverRead),
    staleTime: 0,
  });

  vi.setSystemTime(Date.now() + 1000);

  return [answer, ...(await answers(client, ask, times - 1))];
}

test("a pull request's threads are asked of GitHub by the directory and the pull request, and where it can't be asked, those read before stay, with when they were asked for, and why", async () => {
  const missing = { kind: "missing" } as const;

  const ask = vi
    .fn<Ask>()
    .mockResolvedValueOnce(missing)
    .mockResolvedValueOnce(read)
    .mockResolvedValueOnce(missing)
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockResolvedValueOnce(read);

  await expect(answers(new QueryClient(), ask, 5)).resolves.toStrictEqual([
    { read: undefined, failure: missing },
    { read: { threads: read, asked: 1000 }, failure: undefined },
    { read: { threads: read, asked: 1000 }, failure: missing },
    {
      read: { threads: read, asked: 1000 },
      failure: { kind: "unanswered", reason: "Disconnected" },
    },
    { read: { threads: read, asked: 4000 }, failure: undefined },
  ]);
  expect(ask.mock.calls[0]).toStrictEqual([{ directory, pullRequest }]);
});

test("where a client that hasn't read the pull request can't, it has what any last read of it, where that's to be had", async () => {
  const signedOut = { kind: "signedOut" } as const;
  const ask = vi.fn<Ask>().mockResolvedValue(signedOut);
  const last = { threads: read, asked: 500 };

  const askLast = vi
    .fn<AskLast>()
    .mockResolvedValueOnce({ last })
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockResolvedValueOnce({ last: null });

  async function first() {
    const known = await new QueryClient().fetchQuery(
      threadsQuery(directory, pullRequest, true, ask, askLast),
    );

    return known;
  }

  await expect(first()).resolves.toStrictEqual({ read: last, failure: signedOut });
  await expect(first()).resolves.toStrictEqual({ read: undefined, failure: signedOut });
  await expect(first()).resolves.toStrictEqual({ read: undefined, failure: signedOut });
  expect(askLast.mock.calls[0]).toStrictEqual([{ directory, pullRequest }]);
});

test("the commit the pull request's branch is at is as it was last read, where it has been", () => {
  const failure = { kind: "signedOut" } as const;

  const known = [
    { read: { threads: read, asked: 0 }, failure },
    { read: undefined, failure },
    undefined,
  ];

  expect(known.map(headOf)).toStrictEqual([read.head, undefined, undefined]);
});

test("what one pull request's threads were read as is no other's", async () => {
  const client = new QueryClient();
  const ask = vi.fn<Ask>().mockResolvedValue(read);
  const missing = vi.fn<Ask>().mockResolvedValue({ kind: "missing" });

  await client.fetchQuery(threadsQuery(directory, pullRequest, true, ask, neverRead));

  const others = [
    { ...pullRequest, number: 13 },
    { ...pullRequest, repository: "octo/other" },
    { ...pullRequest, host: "github.example.com" },
  ].map((other) => threadsQuery(directory, other, true, missing, neverRead));

  await expect(
    Promise.all(
      [...others, threadsQuery("/other", pullRequest, true, missing, neverRead)].map(
        async (query) => {
          const known = await client.fetchQuery(query);

          return known.read;
        },
      ),
    ),
  ).resolves.toStrictEqual([undefined, undefined, undefined, undefined]);
});

test("the threads are asked for only while the panel shows, of a branch that has a pull request, each minute, and not again as the worktree or its commits change", async () => {
  const ask = vi.fn<Ask>();
  const query = threadsQuery(directory, pullRequest, true, ask, neverRead);
  const { pullRequest: none } = { pullRequest: undefined };

  expect(query).toMatchObject({ enabled: true, refetchInterval: 60_000, retry: false });
  expect(query.queryKey[0]).toBe("pull request threads");
  expect(threadsQuery(directory, pullRequest, false, ask, neverRead).enabled).toBe(false);
  expect(threadsQuery(directory, none, true, ask, neverRead).enabled).toBe(false);
  await expect(
    threadsQuery(directory, none, true, ask, neverRead).queryFn({ client: new QueryClient() }),
  ).resolves.toStrictEqual({ read: undefined, failure: undefined });
});

// Without a merge base, or anything sent to an agent, whitespace changes shown.
const by: PlacedBy = { reviewBase: null, hideWhitespace: false, versions: new Map() };

const place: ThreadPlace = { kind: "nowhere", why: "gone", path: "a.txt" };

test("where the threads are here is asked of git, by where GitHub has them, the pull request's commits, and where the branch left its base", async () => {
  const ask = vi.fn<AskPlaces>().mockResolvedValue({ places: [["t1", place]] });
  const { id, position } = pullThread();

  await expect(
    placesQuery(
      directory,
      read,
      { ...by, reviewBase: mergeBase, hideWhitespace: true },
      ask,
    ).queryFn(),
  ).resolves.toStrictEqual([["t1", place]]);
  await placesQuery(directory, read, by, ask).queryFn();

  const asked = {
    directory,
    head: read.head,
    base: read.base,
    threads: [{ id, position }],
    reviewBase: mergeBase,
    hideWhitespace: true,
  };

  expect(ask.mock.calls).toStrictEqual([
    [asked],
    [{ ...asked, reviewBase: null, hideWhitespace: false }],
  ]);
});

test("a thread's file that commits only here have changed isn't said to be, once the pull request's merged", async () => {
  const ask = vi
    .fn<AskPlaces>()
    .mockResolvedValue({ places: [["t1", { ...place, file: "unpushed" }]] });

  await expect(
    placesQuery(directory, { ...read, state: "merged" }, by, ask).queryFn(),
  ).resolves.toStrictEqual([["t1", place]]);
});

test("where the threads are is asked again as the worktree or its commits change, staying as it was until it's answered, once there are threads, and it's known whether the branch left a base", () => {
  const ask = vi.fn<AskPlaces>();
  const query = placesQuery(directory, read, by, ask);
  const { base: unknown } = { base: undefined };

  expect(query).toMatchObject({
    enabled: true,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  expect(query.queryKey.slice(0, 3)).toStrictEqual(["numbered", directory, "thread places"]);
  expect(placesQuery(directory, read, { ...by, reviewBase: unknown }, ask).enabled).toBe(false);
  expect(placesQuery(directory, { ...read, threads: [] }, by, ask).enabled).toBe(false);
  expect(placesQuery(directory, unknown, by, ask).enabled).toBe(false);
});

test("where the threads are isn't asked before they're read, as none is anywhere yet", async () => {
  const ask = vi.fn<AskPlaces>();
  const { read: unread } = { read: undefined };

  await expect(placesQuery(directory, unread, by, ask).queryFn()).resolves.toStrictEqual([]);
  expect(ask).not.toHaveBeenCalled();
});

test("where the threads are is another question once anything it's asked by changes, or a commit that couldn't be fetched can be, and the same one as a thread's comments change", () => {
  const ask = vi.fn<AskPlaces>();

  function keyOf(given: Partial<ThreadsRead>, placed: Partial<PlacedBy> = {}): string {
    const { queryKey } = placesQuery(directory, { ...read, ...given }, { ...by, ...placed }, ask);

    return JSON.stringify(queryKey);
  }

  const moved = pullThread({ position: { ...pullThread().position, path: "b.txt" } });

  const keys = [
    keyOf({}),
    keyOf({}, { hideWhitespace: true }),
    keyOf({}, { reviewBase: mergeBase }),
    keyOf({}, { versions: new Map([["t1", "100644 aaaa"]]) }),
    keyOf({ head: "3333cccc" }),
    keyOf({ base: "3333cccc" }),
    keyOf({ unfetched: "Offline" }),
    keyOf({ state: "merged" }),
    keyOf({ threads: [moved] }),
  ];

  expect(new Set(keys).size).toBe(keys.length);
  expect(keyOf({ threads: [{ ...pullThread(), comments: [] }] })).toBe(keys[0]);
});

test("how the file of a thread sent to an agent has changed since is asked with where it is, by the file's version then", async () => {
  const ask = vi.fn<AskPlaces>().mockResolvedValue({ places: [] });
  const threads = [pullThread(), pullThread({ id: "t2" })];
  const versions = new Map([["t2", "100644 aaaa"]]);

  await placesQuery(directory, { ...read, threads }, { ...by, versions }, ask).queryFn();

  expect(ask.mock.calls[0]?.[0].threads).toStrictEqual([
    { id: "t1", position: pullThread().position },
    { id: "t2", position: pullThread().position, version: "100644 aaaa" },
  ]);
});

const between = { from: "aaaa1111", to: "bbbb2222" };

test("where the diffs of the commits selected have the threads is asked by the threads, the pull request's commits, and what the diffs go between, and read with that", async () => {
  const on = { path: "a.txt", side: "old", line: 3, isChanged: true } as const;
  const ask = vi.fn<AskBetween>().mockResolvedValue({ places: [["t1", on]] });
  const query = inCommitsQuery(directory, read, { between }, true, ask);
  const { id, position } = pullThread();

  await expect(query.queryFn()).resolves.toStrictEqual({
    between,
    places: new Map([["t1", on]]),
  });
  expect(ask.mock.calls).toStrictEqual([
    [
      {
        directory,
        hideWhitespace: true,
        head: read.head,
        base: read.base,
        threads: [{ id, position }],
        ...between,
      },
    ],
  ]);
  expect(query).toMatchObject({ enabled: true, staleTime: Infinity });
  expect(query.queryKey.slice(0, 3)).toStrictEqual(["commits", directory, "threads in commits"]);
});

test("where the diffs of commits have the threads isn't asked while none are selected, or there are no threads, or none read", async () => {
  const ask = vi.fn<AskBetween>();
  const { none } = { none: undefined };

  const queries = [
    inCommitsQuery(directory, read, none, false, ask),
    inCommitsQuery(directory, read, { between: none }, false, ask),
    inCommitsQuery(directory, none, { between }, false, ask),
    inCommitsQuery(directory, { ...read, threads: [] }, { between }, false, ask),
  ];

  expect(queries.map(({ enabled }) => enabled)).toStrictEqual([false, false, false, false]);

  await Promise.all(
    queries.map(async ({ queryFn }) => {
      await expect(queryFn()).resolves.toBeNull();
    }),
  );

  expect(ask).not.toHaveBeenCalled();
});

test("where the diffs of commits have the threads is another question once anything it's asked by changes, or a commit that couldn't be fetched can be", () => {
  const ask = vi.fn<AskBetween>();

  function keyOf(given: Partial<ThreadsRead>, to = between, hideWhitespace = false): string {
    return JSON.stringify(
      inCommitsQuery(directory, { ...read, ...given }, { between: to }, hideWhitespace, ask)
        .queryKey,
    );
  }

  const keys = [
    keyOf({}),
    keyOf({}, between, true),
    keyOf({}, { ...between, to: "cccc3333" }),
    keyOf({ unfetched: "Offline" }),
    keyOf({ threads: [pullThread({ id: "t2" })] }),
  ];

  expect(new Set(keys).size).toBe(keys.length);
});

test("a pull request of another host's than GitHub is reviewed as none is", () => {
  expect(onGitHub(pullRequest)).toBe(pullRequest);
  expect(onGitHub({ ...pullRequest, host: "gitlab.com", isGitHub: false })).toBeUndefined();
  expect(onGitHub(null)).toBeUndefined();
});

test("the threads are read again as what shows them opens, but for within five seconds of when they last were, unless they couldn't be, and until they first are, as they're being read then", () => {
  const readAt = 60_000;

  const { failure: none } = { failure: undefined };
  const known = { read: none, failure: none };
  const failed = { read: none, failure: { kind: "signedOut" } } as const;

  expect(
    [0, 4999, 5000, 90_000].map((after) => rereads(known, readAt, readAt + after)),
  ).toStrictEqual([false, false, true, true]);
  expect(rereads(failed, readAt, readAt)).toBe(true);
  expect(rereads(none, readAt, readAt)).toBe(false);
  expect(rereads(none, 0, 90_000)).toBe(false);
});
