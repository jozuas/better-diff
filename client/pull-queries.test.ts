import { QueryClient, keepPreviousData } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ThreadPlace, ThreadsRead } from "../shared/pull-threads";
import { mergeBase } from "../test/merge-base";
import { pullThread, threadsRead } from "../test/pull-threads";
import { onGitHub, placesQuery, threadsQuery } from "./pull-queries";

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

type AskPlaces = Parameters<typeof placesQuery>[4];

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
    ...threadsQuery(directory, pullRequest, true, ask),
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

test("what one pull request's threads were read as is no other's", async () => {
  const client = new QueryClient();
  const ask = vi.fn<Ask>().mockResolvedValue(read);
  const missing = vi.fn<Ask>().mockResolvedValue({ kind: "missing" });

  await client.fetchQuery(threadsQuery(directory, pullRequest, true, ask));

  const others = [
    { ...pullRequest, number: 13 },
    { ...pullRequest, repository: "octo/other" },
    { ...pullRequest, host: "github.example.com" },
  ].map((other) => threadsQuery(directory, other, true, missing));

  await expect(
    Promise.all(
      [...others, threadsQuery("/other", pullRequest, true, missing)].map(async (query) => {
        const known = await client.fetchQuery(query);

        return known.read;
      }),
    ),
  ).resolves.toStrictEqual([undefined, undefined, undefined, undefined]);
});

test("the threads are asked for only while the panel shows, of a branch that has a pull request, each minute, and not again as the worktree or its commits change", async () => {
  const ask = vi.fn<Ask>();
  const query = threadsQuery(directory, pullRequest, true, ask);
  const { pullRequest: none } = { pullRequest: undefined };

  expect(query).toMatchObject({ enabled: true, refetchInterval: 60_000, retry: false });
  expect(query.queryKey[0]).toBe("pull request threads");
  expect(threadsQuery(directory, pullRequest, false, ask).enabled).toBe(false);
  expect(threadsQuery(directory, none, true, ask).enabled).toBe(false);
  await expect(
    threadsQuery(directory, none, true, ask).queryFn({ client: new QueryClient() }),
  ).resolves.toStrictEqual({ read: undefined, failure: undefined });
});

const place: ThreadPlace = { kind: "nowhere", why: "gone", path: "a.txt" };

test("where the threads are here is asked of git, by where GitHub has them, the pull request's commits, and where the branch left its base", async () => {
  const ask = vi.fn<AskPlaces>().mockResolvedValue({ places: [["t1", place]] });
  const { id, position } = pullThread();

  await expect(placesQuery(directory, read, mergeBase, true, ask).queryFn()).resolves.toStrictEqual(
    [["t1", place]],
  );
  await placesQuery(directory, read, null, false, ask).queryFn();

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

test("where the threads are is asked again as the worktree or its commits change, staying as it was until it's answered, once there are threads, and it's known whether the branch left a base", () => {
  const ask = vi.fn<AskPlaces>();
  const query = placesQuery(directory, read, null, false, ask);
  const { base: unknown } = { base: undefined };

  expect(query).toMatchObject({
    enabled: true,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  expect(query.queryKey.slice(0, 3)).toStrictEqual(["numbered", directory, "thread places"]);
  expect(placesQuery(directory, read, unknown, false, ask).enabled).toBe(false);
  expect(placesQuery(directory, { ...read, threads: [] }, null, false, ask).enabled).toBe(false);
  expect(placesQuery(directory, unknown, null, false, ask).enabled).toBe(false);
});

test("where the threads are isn't asked before they're read, as none is anywhere yet", async () => {
  const ask = vi.fn<AskPlaces>();
  const { read: unread } = { read: undefined };

  await expect(placesQuery(directory, unread, null, false, ask).queryFn()).resolves.toStrictEqual(
    [],
  );
  expect(ask).not.toHaveBeenCalled();
});

test("where the threads are is another question once anything it's asked by changes, or a commit that couldn't be fetched can be, and the same one as a thread's comments change", () => {
  const ask = vi.fn<AskPlaces>();

  function keyOf(...given: [ThreadsRead, Parameters<typeof placesQuery>[2], boolean]): string {
    return JSON.stringify(placesQuery(directory, ...given, ask).queryKey);
  }

  const moved = pullThread({ position: { ...pullThread().position, path: "b.txt" } });

  const keys = [
    keyOf(read, null, false),
    keyOf(read, null, true),
    keyOf(read, mergeBase, false),
    keyOf({ ...read, head: "3333cccc" }, null, false),
    keyOf({ ...read, base: "3333cccc" }, null, false),
    keyOf({ ...read, unfetched: "Offline" }, null, false),
    keyOf({ ...read, threads: [moved] }, null, false),
  ];

  expect(new Set(keys).size).toBe(keys.length);
  expect(keyOf({ ...read, threads: [{ ...pullThread(), comments: [] }] }, null, false)).toBe(
    keys[0],
  );
});

test("a pull request of another host's than GitHub is reviewed as none is", () => {
  expect(onGitHub(pullRequest)).toBe(pullRequest);
  expect(onGitHub({ ...pullRequest, host: "gitlab.com", isGitHub: false })).toBeUndefined();
  expect(onGitHub(null)).toBeUndefined();
  expect(onGitHub(undefined)).toBeUndefined();
});
