import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import { keeping } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { noReview } from "../shared/review";
import { lastReviewOf, lastReviewQuery } from "./last-review";

const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };
const other = { tree: "9999cccc", sent: 1_700_000_001_000 };
const sent: Metadata = keeping({ review: { ...noReview, reviewed }, taken: [] });

test.each([
  ["the worktree it has reviewed", { metadata: sent }, reviewed],
  ["none, where it has none", { metadata: {} }, "none"],
  ["none, where it keeps nothing for plugins", {}, "none"],
  ["none, where it no longer has the workspace", null, "none"],
] as const)(
  "with none told of, the last review is as the host has the workspace: %s",
  async (_, workspace, answer) => {
    const query = lastReviewQuery("w", "none", async () => {
      const now = await Promise.resolve(workspace);

      return now;
    });

    await expect(new QueryClient().fetchQuery(query)).resolves.toStrictEqual(answer);
  },
);

test("the host is asked for the last review again each time none is told of, but not while one is, nor until it's known", async () => {
  const refresh = vi.fn<() => Promise<{ metadata: Metadata }>>();

  refresh.mockResolvedValueOnce({ metadata: sent }).mockResolvedValue({ metadata: {} });

  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const observer = new QueryObserver(client, lastReviewQuery("w", undefined, refresh));
  const stop = observer.subscribe(vi.fn<() => void>());

  expect(refresh).toHaveBeenCalledTimes(0);

  observer.setOptions(lastReviewQuery("w", "none", refresh));
  await vi.waitFor(() => {
    expect(observer.getCurrentResult().data).toStrictEqual(reviewed);
  });
  observer.setOptions(lastReviewQuery("w", reviewed, refresh));

  expect(refresh).toHaveBeenCalledTimes(1);

  observer.setOptions(lastReviewQuery("w", "none", refresh));

  expect(lastReviewOf("none", observer.getCurrentResult())).toBeUndefined();

  await vi.waitFor(() => {
    expect(observer.getCurrentResult().data).toBe("none");
  });

  expect(refresh).toHaveBeenCalledTimes(2);

  stop();
});

test("the last review is asked for under its own name, of each workspace on its own", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });

  const answers = await Promise.all(
    (
      [
        ["w", sent],
        ["v", {}],
      ] as const
    ).map(async ([workspace, metadata]) => {
      const { queryKey, queryFn } = lastReviewQuery(
        workspace,
        "none",
        vi.fn<() => Promise<{ metadata: Metadata }>>().mockResolvedValue({ metadata }),
      );

      expect(queryKey[0]).toBe("last review");

      const answer = await client.fetchQuery({ queryKey, queryFn });

      return answer;
    }),
  );

  expect(answers).toStrictEqual([reviewed, "none"]);
});

const answered = { data: other, error: null, isFetching: false };
const failed = new Error("The host is offline.");

test.each([
  ["what's told, once one is, whatever the host answered", reviewed, answered, reviewed],
  ["what's told, while the host's asked", reviewed, { ...answered, isFetching: true }, reviewed],
  ["unknown, until anything's told of the workspace", undefined, answered, undefined],
  ["what the host answers, with none told of", "none", answered, other],
  ["none, once the host answers that it has none", "none", { ...answered, data: "none" }, "none"],
  ["unknown, until the host answers", "none", { ...answered, isFetching: true }, undefined],
  ["none, where the host can't be asked", "none", { ...answered, error: failed }, "none"],
] as const)("the last review is %s", (_, told, asked, last) => {
  expect(lastReviewOf(told, asked)).toStrictEqual(last);
});
