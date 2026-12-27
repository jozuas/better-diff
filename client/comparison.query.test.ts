import * as fc from "fast-check";
import { expect, test } from "vitest";

import { comparisonOf } from "../test/compared";
import { comparisonQuery } from "./comparison";
import type { Comparison } from "./comparison";

const pullRequest = {
  number: 12,
  branch: "a",
  base: "main",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

const commits = { head: "aaaa1111", base: "bbbb2222" };

// Where the pull request is on GitHub, once it's merged, and while it isn't, or where that's gone on to.
const merged = { commits, isMerged: true };

const unmerged = [commits, { ...commits, base: "cccc3333" }].map((at) => ({
  commits: at,
  isMerged: false,
}));

// Where it is there, and what the server's told of that.
const sent = fc.constantFrom(
  { pullAt: undefined, pullCommits: null },
  ...[merged, ...unmerged].map((pullAt) => ({ pullAt, pullCommits: pullAt.commits })),
);

const mergedAt = fc.constantFrom(undefined, merged, {
  ...merged,
  commits: { ...commits, head: "dddd" },
});

const pick = fc.constantFrom("default", "worktree", "refs/heads/a", "1234abcd");

const asked = fc.record(
  {
    base: pick,
    head: pick,
    bases: fc.dictionary(
      fc.constantFrom("refs/heads/a", "refs/heads/b"),
      fc.constantFrom("refs/heads/a", "refs/remotes/origin/a"),
      { noNullPrototype: true },
    ),
    pullRequest: fc.constantFrom(null, pullRequest, { ...pullRequest, base: "next" }),
  },
  { noNullPrototype: true },
);

test("a comparison is read of the directory's worktree, with what's picked, the bases kept and the pull request, and where that is on GitHub, once it's read", async () => {
  await fc.assert(
    fc.asyncProperty(asked, sent, async (picked, { pullAt, pullCommits }) => {
      const comparison = comparisonOf();
      const inputs: unknown[] = [];

      const query = comparisonQuery("/repository", { ...picked, pullAt }, async (input) => {
        inputs.push(input);
        await Promise.resolve();

        return comparison;
      });

      await expect(query.queryFn()).resolves.toBe(comparison);

      expect(inputs).toStrictEqual([{ directory: "/repository", ...picked, pullCommits }]);
    }),
  );
});

async function read(): Promise<Comparison> {
  await Promise.resolve();

  return comparisonOf();
}

test("the query of a comparison is of its directory's commits, and another for another directory, what's picked, the bases kept or the pull request, and once that's merged, where it was then", () => {
  const picked = {
    base: "default",
    head: "worktree",
    bases: {},
    pullRequest: null,
    pullAt: undefined,
  };

  const { queryKey } = comparisonQuery("/repository", picked, read);

  expect(queryKey.slice(0, 3)).toStrictEqual(["commits", "/repository", "comparison"]);
  expect(
    unmerged.map((at) => comparisonQuery("/repository", { ...picked, pullAt: at }, read).queryKey),
  ).toStrictEqual([queryKey, queryKey]);

  const query = fc.tuple(fc.constantFrom("/one", "/other"), asked, mergedAt);

  fc.assert(
    fc.property(query, query, (first, second) => {
      const same = fc.stringify(first) === fc.stringify(second);

      const [key, otherKey] = [first, second].map(
        ([directory, given, pullAt]) =>
          comparisonQuery(directory, { ...given, pullAt }, read).queryKey,
      );

      expect(JSON.stringify(key) === JSON.stringify(otherKey)).toBe(same);
    }),
  );
});

test("a comparison is read only once the pull request has been asked for, whether or not there is one", () => {
  const picked = { base: "default", head: "worktree", bases: {}, pullAt: undefined };

  expect(comparisonQuery("/", { ...picked, pullRequest: undefined }, read).enabled).toBe(false);
  expect(comparisonQuery("/", { ...picked, pullRequest: null }, read).enabled).toBe(true);
  expect(comparisonQuery("/", { ...picked, pullRequest }, read).enabled).toBe(true);
});
