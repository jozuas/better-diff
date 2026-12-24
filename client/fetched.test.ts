import { afterEach, expect, test, vi } from "vitest";

import { comparedCommit, feature, originMain } from "../test/compared";
import { fetchedQuery, fetchedText } from "./fetched";

afterEach(() => {
  vi.useRealTimers();
});

type Asked = Parameters<Parameters<typeof fetchedQuery>[3]>[0];

// What reads when a remote branch was last fetched, and what it's been asked to read.
function reading() {
  const asked: Asked[] = [];

  return {
    asked,
    read: async (input: Asked) => {
      asked.push(input);
      await Promise.resolve();

      return { fetched: { remote: "origin", at: 1000 } };
    },
  };
}

test("when the base was last fetched is read of a remote branch, each time the pointer comes to rest on its name", async () => {
  vi.useFakeTimers({ now: 5_000_000 });

  const { asked, read } = reading();
  const query = fetchedQuery("/repository", originMain, true, read);

  expect(query).toMatchObject({
    queryKey: ["fetched", "/repository", "refs/remotes/origin/main"],
    enabled: true,
    staleTime: 0,
  });
  expect(fetchedQuery("/repository", originMain, false, read).enabled).toBe(false);
  await expect(query.queryFn()).resolves.toStrictEqual({
    fetched: { remote: "origin", at: 1000 },
    readAt: 5_000_000,
  });
  expect(asked).toStrictEqual([{ directory: "/repository", ref: "refs/remotes/origin/main" }]);
});

test.each([
  ["a local branch", feature, "refs/heads/feature"],
  ["a commit", comparedCommit("9999ffff"), ""],
  ["no base", null, ""],
])("%s has nothing read of when it was last fetched", (_, base, ref) => {
  const { queryKey, enabled } = fetchedQuery("/repository", base, true, reading().read);

  expect(queryKey).toStrictEqual(["fetched", "/repository", ref]);
  expect(enabled).toBe(false);
});

test.each([
  [30, "just now"],
  [2 * 60 * 60, "2h ago"],
])("fetched %i seconds before it's read, a remote says so, as the last time known", (ago, says) => {
  const fetched = { remote: "upstream", at: 10_000 - ago };

  expect(fetchedText({ fetched, readAt: 10_000_000 })).toBe(
    `Last known fetch of upstream: ${says}`,
  );
});

test("a remote branch nothing says was fetched has nothing said of it", () => {
  expect(fetchedText({ fetched: null, readAt: 10_000_000 })).toBeUndefined();
});
