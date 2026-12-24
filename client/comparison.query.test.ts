import * as fc from "fast-check";
import { expect, test } from "vitest";

import { comparisonOf } from "../test/compared";
import { comparisonQuery } from "./comparison";
import type { Comparison } from "./comparison";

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
  },
  { noNullPrototype: true },
);

test("a comparison is read of the directory's worktree, with what's picked and the bases kept", async () => {
  await fc.assert(
    fc.asyncProperty(asked, async (picked) => {
      const comparison = comparisonOf();
      const inputs: unknown[] = [];

      const query = comparisonQuery("/repository", picked, async (input) => {
        inputs.push(input);
        await Promise.resolve();

        return comparison;
      });

      await expect(query.queryFn()).resolves.toBe(comparison);
      expect(inputs).toStrictEqual([{ directory: "/repository", ...picked }]);
    }),
  );
});

async function read(): Promise<Comparison> {
  await Promise.resolve();

  return comparisonOf();
}

test("the query of a comparison is of its directory's commits, and another for another directory, what's picked or the bases kept", () => {
  const picked = { base: "default", head: "worktree", bases: {} };

  expect(comparisonQuery("/repository", picked, read).queryKey.slice(0, 3)).toStrictEqual([
    "commits",
    "/repository",
    "comparison",
  ]);

  const directory = fc.constantFrom("/one", "/other");

  fc.assert(
    fc.property(directory, asked, directory, asked, (one, first, other, second) => {
      const same = fc.stringify([one, first]) === fc.stringify([other, second]);
      const key = comparisonQuery(one, first, read).queryKey;
      const otherKey = comparisonQuery(other, second, read).queryKey;

      expect(JSON.stringify(key) === JSON.stringify(otherKey)).toBe(same);
    }),
  );
});
