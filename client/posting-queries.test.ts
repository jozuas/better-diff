import { QueryClient, keepPreviousData, skipToken } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import type { CommentPlace } from "../shared/posting";
import { mergeBase } from "../test/merge-base";
import { commentOn, place, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import {
  commentPlacesOf,
  commentPlacesQuery,
  placesRead,
  settledAsked,
  settledQuery,
} from "./posting-queries";
import { numberedOf } from "./refresh";

const directory = "/repository";

const read = threadsRead();

const comments = [commentOn()];

type AskPlaces = Parameters<typeof commentPlacesQuery>[5];

type AskSettled = Parameters<typeof settledQuery>[3];

type PlacesInput = [
  Parameters<typeof commentPlacesQuery>[1],
  Parameters<typeof commentPlacesQuery>[2],
  boolean,
  typeof comments,
];

const { base: unknown } = { base: undefined };

test("where the comments go is asked of git, by the pull request's commits, where the branch left its base, and whether whitespace is hidden", async () => {
  const at: CommentPlace = { kind: "postable", place, isWhole: true };

  const ask = vi
    .fn<AskPlaces>()
    .mockResolvedValueOnce({ places: [[1, at]] })
    .mockResolvedValueOnce({ places: null });

  const client = new QueryClient();

  await expect(
    client.fetchQuery(commentPlacesQuery(directory, read, mergeBase, true, comments, ask)),
  ).resolves.toStrictEqual([[1, at]]);
  await expect(
    client.fetchQuery(commentPlacesQuery(directory, read, null, false, [], ask)),
  ).resolves.toBeNull();

  const asked = { directory, head: read.head, base: read.base };

  expect(ask.mock.calls).toStrictEqual([
    [{ ...asked, reviewBase: mergeBase, hideWhitespace: true, comments }],
    [{ ...asked, reviewBase: null, hideWhitespace: false, comments: [] }],
  ]);
});

test("where the comments go is asked again as the worktree or its commits change, staying as it was until it's answered, and not until it's known whether the branch left a base", () => {
  const ask = vi.fn<AskPlaces>();
  const query = commentPlacesQuery(directory, read, null, false, comments, ask);

  expect(query).toMatchObject({
    staleTime: Infinity,
    retry: false,
    placeholderData: keepPreviousData,
  });
  expect(query.queryFn).not.toBe(skipToken);
  expect(commentPlacesQuery(directory, read, unknown, false, comments, ask).queryFn).toBe(
    skipToken,
  );
});

test("where the comments go is kept apart, among what's read again as the worktree or its commits change", () => {
  const { queryKey } = commentPlacesQuery(
    directory,
    read,
    null,
    false,
    comments,
    vi.fn<AskPlaces>(),
  );

  const started = commentPlacesOf(directory);

  expect(queryKey.slice(0, started.length)).toStrictEqual(started);
  expect(started).toStrictEqual([...numberedOf(directory), "comment places"]);
});

test("where the comments go is another question once anything it's asked by changes, or a commit that couldn't be fetched can be", () => {
  const ask = vi.fn<AskPlaces>();

  function keyOf(...given: PlacesInput): string {
    return JSON.stringify(commentPlacesQuery(directory, ...given, ask).queryKey);
  }

  const keys = [
    keyOf(read, null, false, comments),
    keyOf(read, null, true, comments),
    keyOf(read, mergeBase, false, comments),
    keyOf(read, unknown, false, comments),
    keyOf({ ...read, head: "3333cccc" }, null, false, comments),
    keyOf({ ...read, base: "3333cccc" }, null, false, comments),
    keyOf({ ...read, unfetched: "Offline" }, null, false, comments),
    keyOf(read, null, false, [commentOn({ line: 2 })]),
  ];

  expect(new Set(keys).size).toBe(keys.length);
  expect(keyOf(threadsRead({ threads: [] }), null, false, [commentOn()])).toBe(keys[0]);
});

const at: CommentPlace = { kind: "not", why: "gone" };

test("where the comments went still shows until it's known where they go, but nothing's posted by it", () => {
  const shown = new Map([[1, at]]);
  const data: [number, CommentPlace][] = [[1, at]];

  expect(placesRead({ data, error: null, isPlaceholderData: false })).toStrictEqual({
    shown,
    places: shown,
    unplaced: undefined,
  });
  expect(placesRead({ data, error: null, isPlaceholderData: true })).toStrictEqual({
    shown,
    places: undefined,
    unplaced: undefined,
  });
});

test("where the comments go is nowhere without the pull request's commits, and unknown until it's read, or where it can't be", () => {
  expect(placesRead({ data: null, error: null, isPlaceholderData: false })).toStrictEqual({
    shown: undefined,
    places: null,
    unplaced: undefined,
  });

  const { data } = { data: undefined };

  expect(
    placesRead({ data, error: new Error("Timed out"), isPlaceholderData: false }),
  ).toStrictEqual({ shown: undefined, places: undefined, unplaced: "Timed out" });
});

const workspace = "wks_1";

const settled = { isSettled: true, came: null } as const;

const unsettled = { isSettled: false, attempt: null } as const;

test("whether posting is settled is asked for by the workspace and its pull request", async () => {
  const ask = vi.fn<AskSettled>().mockResolvedValue(unsettled);
  const query = settledQuery(workspace, pullRequest, true, ask, () => {});

  await expect(new QueryClient().fetchQuery(query)).resolves.toBe(false);
  expect(ask.mock.calls).toStrictEqual([[{ workspace, pullRequest, attempt: null }]]);
});

test("whether posting is settled is asked for each time the panel shows, once its pull request is known, and again only while it isn't", () => {
  const { pullRequest: none } = { pullRequest: undefined };
  const ask = vi.fn<AskSettled>();
  const query = settledQuery(workspace, pullRequest, true, ask, () => {});

  expect(query).toMatchObject({ enabled: true, staleTime: 0, retry: false });
  expect(settledQuery(workspace, pullRequest, false, ask, () => {}).enabled).toBe(false);
  expect(settledQuery(workspace, none, true, ask, () => {}).enabled).toBe(false);
  expect(
    [true, false, unknown].map((data) => query.refetchInterval({ state: { data } })),
  ).toStrictEqual([false, 15_000, 15_000]);
});

test("without a pull request, nothing's left of posting to one", async () => {
  const { pullRequest: none } = { pullRequest: undefined };
  const ask = vi.fn<AskSettled>();
  const query = settledQuery(workspace, none, true, ask, () => {});

  await expect(new QueryClient().fetchQuery(query)).resolves.toBe(true);
  expect(ask).not.toHaveBeenCalled();
});

test("whether posting is settled is one workspace's and pull request's alone", () => {
  const each = [
    { workspace, pullRequest },
    { workspace: "wks_2", pullRequest },
    { workspace, pullRequest: { ...pullRequest, number: 13 } },
    { workspace, pullRequest: { ...pullRequest, repository: "octo/other" } },
    { workspace, pullRequest: { ...pullRequest, host: "github.example.com" } },
    { workspace, pullRequest: undefined },
  ].map((given) =>
    JSON.stringify(
      settledQuery(given.workspace, given.pullRequest, true, vi.fn<AskSettled>(), () => {})
        .queryKey,
    ),
  );

  expect(new Set(each).size).toBe(each.length);
  expect(each[0]).toContain("review settled");
});

test("once posting is settled after it wasn't, it's said to be, once, and not where it was from the start", async () => {
  const onSettled = vi.fn<() => void>();
  const client = new QueryClient();

  // How often it's been said once it's asked again, and answered so.
  async function saidOnce(answer: Awaited<ReturnType<AskSettled>>): Promise<number> {
    const ask = vi.fn<AskSettled>().mockResolvedValue(answer);

    await client.fetchQuery(settledQuery(workspace, pullRequest, true, ask, onSettled));

    return onSettled.mock.calls.length;
  }

  await expect(saidOnce(settled)).resolves.toBe(0);
  await expect(saidOnce(unsettled)).resolves.toBe(0);
  await expect(saidOnce(unsettled)).resolves.toBe(0);
  await expect(saidOnce(settled)).resolves.toBe(1);
  await expect(saidOnce(settled)).resolves.toBe(1);
});

test("posting isn't settled where it couldn't be asked whether it is, and unknown until it's been asked", () => {
  const { data } = { data: undefined };

  expect([
    settledAsked({ data: true, error: null }),
    settledAsked({ data: false, error: null }),
    settledAsked({ data, error: new Error("Disconnected") }),
    settledAsked({ data, error: null }),
  ]).toStrictEqual([true, false, false, undefined]);
});
