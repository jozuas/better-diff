import { expect, test } from "vitest";

import { keepForPaseo } from "../test/comparison";
import { inRepository } from "../test/repository";
import { madeForPull } from "./paseo-worktree";

const target = { headRef: "fix-login", changeRequestNumber: 12, localBranchName: "ada/fix-login" };
const made = { version: 2, changeRequestLookupTarget: target };

test.each([
  ["as Paseo first kept it", { ...made, version: 1 }, 12],
  ["as Paseo keeps it since", made, 12],
  ["as a later version of Paseo keeps it", { ...made, version: 3 }, undefined],
  ["with no pull request", { version: 2 }, undefined],
  [
    "with its branch alone",
    { ...made, changeRequestLookupTarget: { headRef: "fix-login" } },
    undefined,
  ],
  [
    "with what's no pull request's number",
    { ...made, changeRequestLookupTarget: { ...target, changeRequestNumber: 0 } },
    undefined,
  ],
  [
    "checked out as another branch",
    { ...made, changeRequestLookupTarget: { ...target, localBranchName: "ada/fix-login-2" } },
    undefined,
  ],
])(
  "the pull request a worktree was made from is known by what's kept %s",
  async (_, kept, number) => {
    await inRepository(async (repository) => {
      keepForPaseo(repository, JSON.stringify(kept));

      await expect(madeForPull(repository, "ada/fix-login")).resolves.toBe(number);
    });
  },
);

test("a worktree Paseo didn't make was made from no pull request", async () => {
  await inRepository(async (repository) => {
    await expect(madeForPull(repository, "ada/fix-login")).resolves.toBeUndefined();
  });
});
