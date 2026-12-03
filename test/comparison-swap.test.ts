import * as fc from "fast-check";
import { expect, test } from "vitest";

import { headOf, swapped } from "../client/comparison";
import type { Comparison, Picked } from "../client/comparison";
import { branchAt, commit, startOn } from "./commits";
import { compare } from "./comparison";
import { inRepository, runGit, timeout } from "./repository";

// What's picked once the two are swapped, where there's a base to swap with, as there always is
// here.
function swap(comparison: Comparison): Picked {
  const picked = swapped(comparison);

  if (picked === undefined) {
    throw new Error("There's no base to swap with.");
  }

  return picked;
}

// Checks out `work`, or the commit it's at, with HEAD detached.
function checkOutWork(repository: string, detached: boolean): void {
  runGit(repository, ["checkout", "--quiet", ...(detached ? ["--detach"] : []), "work"]);
}

// What's picked of a comparison once it's swapped and swapped back: as it was, but for the branch
// checked out picked as the base, which comes back as the worktree, which it is.
function pickedBack({ picked, worktree }: Comparison): Picked {
  return { ...picked, base: picked.base === worktree.ref ? "worktree" : picked.base };
}

test(
  "swapping the two compares the head with the base the other way round, and swapping them back compares them as before, the worktree and the default base too, whether HEAD names a branch or a commit",
  async () => {
    await inRepository(async (repository) => {
      startOn(repository, "main");

      const shared = commit(repository, "Shared");

      commit(repository, "On main");
      branchAt(repository, "feature", shared);

      const feature = commit(repository, "Feature");

      branchAt(repository, "work", shared);
      commit(repository, "Work");

      const pickable = fc.constantFrom(
        "worktree",
        "default",
        "refs/heads/main",
        "refs/heads/feature",
        "refs/heads/work",
        "refs/heads/gone",
        shared,
        feature,
        "0".repeat(40),
      );

      await fc.assert(
        fc.asyncProperty(fc.boolean(), pickable, pickable, async (detached, base, head) => {
          checkOutWork(repository, detached);

          const before = await compare(repository, { base, head });
          const there = await compare(repository, swap(before));

          expect([there.base, headOf(there)]).toStrictEqual([headOf(before), before.base]);

          const back = await compare(repository, swap(there));

          expect(back).toStrictEqual({ ...before, picked: pickedBack(before) });
        }),
        {
          numRuns: 30,
          examples: [
            [false, "default", "worktree"],
            [true, "default", "worktree"],
            [false, "refs/heads/work", "refs/heads/feature"],
          ],
        },
      );
    });
  },
  timeout,
);
