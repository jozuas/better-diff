import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, remoteBranch } from "../test/commits";
import { baseCandidates, compare, withCandidates } from "../test/comparison";
import { inRepository, runGit } from "../test/repository";

const upstream = "refs/remotes/upstream/next";

// Any of the branches the repository has, but for the one checked out, `work`.
const base = fc.constantFrom(upstream, ...baseCandidates);

test("compares with the base kept for the branch checked out as with the same branch picked, whatever else could be the default base", async () => {
  await inRepository(async (repository) => {
    remoteBranch(repository, "upstream/next", commit(repository, "Upstream"));
    withCandidates(repository, baseCandidates);

    await fc.assert(
      fc.asyncProperty(base, async (kept) => {
        const bases = { "refs/heads/work": kept, "refs/heads/main": "refs/heads/master" };
        const byDefault = await compare(repository, { bases });
        const picked = await compare(repository, { base: kept });

        expect(byDefault).toStrictEqual({
          ...picked,
          picked: { base: "default", head: "worktree" },
          defaultBase: picked.base,
          defaultFrom: "kept",
        });
      }),
      { numRuns: 20 },
    );
  });
});

test.each([
  ["for another branch", { "refs/heads/main": upstream }],
  ["that the repository hasn't", { "refs/heads/work": "refs/heads/gone" }],
  ["that's the branch checked out", { "refs/heads/work": "refs/heads/work" }],
])("takes no default base from one kept %s", async (_, bases) => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);
    remoteBranch(repository, "upstream/next");

    await expect(compare(repository, { bases })).resolves.toStrictEqual(await compare(repository));
  });
});

test("the base kept for a branch is the default one only while the branch is checked out", async () => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);

    const bases = { "refs/heads/work": "refs/heads/master" };
    const other = { defaultBase: { ref: baseCandidates[0] }, defaultFrom: "paseo" };

    runGit(repository, ["checkout", "--quiet", "--detach"]);
    await expect(compare(repository, { bases })).resolves.toMatchObject(other);

    runGit(repository, ["checkout", "--quiet", "main"]);
    await expect(compare(repository, { bases })).resolves.toMatchObject(other);

    runGit(repository, ["checkout", "--quiet", "work"]);
    await expect(compare(repository, { bases })).resolves.toMatchObject({
      defaultBase: { ref: "refs/heads/master" },
      defaultFrom: "kept",
    });

    runGit(repository, ["branch", "--move", "work", "renamed"]);
    await expect(compare(repository, { bases })).resolves.toMatchObject(other);
  });
});
