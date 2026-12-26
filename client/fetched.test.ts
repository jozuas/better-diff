import { afterEach, expect, test, vi } from "vitest";

import { comparedCommit, comparisonOf, feature, originMain } from "../test/compared";
import type { Comparison } from "./comparison";
import { baseTip, fetchedQuery } from "./fetched";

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
])(
  "fetched %i seconds before it's read, the tip of the base's name says so, as the last time known",
  (ago, says) => {
    const fetched = { remote: "upstream", at: 10_000 - ago };

    expect(baseTip(comparisonOf(), { fetched, readAt: 10_000_000 })).toBe(
      `Last known fetch of upstream: ${says}`,
    );
  },
);

test("the tip of a base nothing says was fetched, or that isn't read yet, says only its name, and so does the head's", () => {
  expect(baseTip(comparisonOf(), { fetched: null, readAt: 10_000_000 })).toBeUndefined();
  expect(baseTip(comparisonOf())).toBeUndefined();
  expect(baseTip()).toBeUndefined();
});

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "next",
  repository: "Ada/App",
  host: "github.com",
  isGitHub: true,
};

const anHourAgo = { fetched: { remote: "origin", at: 6400 }, readAt: 10_000_000 };

test("the tip of a default base that isn't known to be the pull request's says so, above when it was last fetched", () => {
  const comparison = comparisonOf({ defaultFrom: "namesake", pullRequest });
  const mayNotBe = "May not be the base of pull request #12, next in Ada/App";

  expect(baseTip(comparison)).toBe(mayNotBe);
  expect(baseTip(comparison, anHourAgo)).toBe(`${mayNotBe}\nLast known fetch of origin: 1h ago`);
});

test.each<[string, Partial<Comparison>]>([
  ["the pull request's", { defaultFrom: "pullRequest", pullRequest }],
  ["one kept for the branch, whatever its pull request's is", { defaultFrom: "kept", pullRequest }],
  ["the default one of a branch without a pull request", { defaultFrom: "remote" }],
  [
    "one the tab picked, whatever the default one is",
    {
      defaultFrom: "namesake",
      pullRequest,
      picked: { base: "refs/remotes/origin/main", head: "worktree" },
    },
  ],
])("the tip of the base's name says only when it was last fetched of %s", (_, given) => {
  expect(baseTip(comparisonOf(given), anHourAgo)).toBe("Last known fetch of origin: 1h ago");
});
