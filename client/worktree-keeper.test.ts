import { expect, test } from "vitest";

import { worktreeKeeper } from "./worktree-keeper";

test("the worktree in the directory is kept as it is, and then as the one reviewed", async () => {
  const asked: unknown[] = [];

  const keeper = worktreeKeeper("/repository", {
    keepWorktree: async (input) => {
      asked.push(input);
      await Promise.resolve();

      return { tree: "7777aaaa" };
    },
    keepReviewed: async (input) => {
      asked.push(input);
      await Promise.resolve();

      return { kept: true };
    },
  });

  await expect(keeper.keepWorktree()).resolves.toStrictEqual({ tree: "7777aaaa" });
  await expect(keeper.keepReviewed("7777aaaa")).resolves.toStrictEqual({ kept: true });
  expect(asked).toStrictEqual([
    { directory: "/repository" },
    { directory: "/repository", tree: "7777aaaa" },
  ]);
});
