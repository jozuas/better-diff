import { join } from "node:path";

import { expect, test } from "vitest";

import { hashOf, remoteBranch } from "../test/commits";
import {
  baseCandidates,
  compare,
  keepForPaseo,
  keepPaseoBase,
  withCandidates,
} from "../test/comparison";
import { inDirectory, inRepository, runGit } from "../test/repository";
import { nameOf } from "./refs";

test.each(baseCandidates.map((first, index) => [first, baseCandidates.slice(index)] as const))(
  "takes %s for the default base, the first of them the repository has",
  async (first, branches) => {
    await inRepository(async (repository) => {
      withCandidates(repository, branches);

      const comparison = await compare(repository);

      expect(comparison.defaultBase).toStrictEqual({
        name: first.replace(/^refs\/(?:heads|remotes)\//u, ""),
        ref: first,
        commit: hashOf(repository, first),
      });
      expect(comparison.base).toStrictEqual(comparison.defaultBase);
      expect(comparison.picked).toStrictEqual({ base: "default", head: "worktree" });
    });
  },
);

test("has no default base where the repository has none of them", async () => {
  await inRepository(async (repository) => {
    withCandidates(repository, []);
    remoteBranch(repository, "origin/other");
    remoteBranch(repository, "upstream/main");

    await expect(compare(repository)).resolves.toMatchObject({ base: null, defaultBase: null });
  });
});

test("never takes the branch checked out for the default base", async () => {
  await inRepository(async (repository) => {
    withCandidates(repository, ["refs/heads/main", "refs/heads/master"]);
    runGit(repository, ["checkout", "--quiet", "main"]);

    await expect(compare(repository)).resolves.toMatchObject({
      worktree: { ref: "refs/heads/main" },
      defaultBase: { ref: "refs/heads/master" },
    });

    keepPaseoBase(repository, "refs/heads/main");

    await expect(compare(repository)).resolves.toMatchObject({
      defaultBase: { ref: "refs/heads/master" },
    });
  });
});

test.each([
  ["of another version", JSON.stringify({ version: 3, baseRef: baseCandidates[0] })],
  ["without a base", JSON.stringify({ version: 2 })],
  ["that isn't JSON", "{"],
])("takes no default base from what Paseo keeps %s", async (_, kept) => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);
    keepForPaseo(repository, kept);

    await expect(compare(repository)).resolves.toMatchObject({
      defaultBase: { ref: "refs/remotes/origin/trunk" },
    });
  });
});

test("reads the base Paseo keeps for a linked worktree from its own git directory", async () => {
  await inRepository(async (repository) => {
    await inDirectory(async (directory) => {
      withCandidates(repository, baseCandidates.slice(1));

      const worktree = join(directory, "linked");

      runGit(repository, ["worktree", "add", "--quiet", "-b", "linked", worktree]);
      keepPaseoBase(worktree, "refs/heads/master");

      await expect(compare(worktree)).resolves.toMatchObject({
        worktree: { name: "linked" },
        defaultBase: { ref: "refs/heads/master" },
      });
      await expect(compare(repository)).resolves.toMatchObject({
        defaultBase: { ref: "refs/remotes/origin/trunk" },
      });
    });
  });
});

test.each([
  ["refs/heads/fix/login", "fix/login"],
  ["refs/remotes/origin/main", "origin/main"],
  ["refs/tags/v1", "refs/tags/v1"],
  ["refs/heads/refs/heads/x", "refs/heads/x"],
])("names %s as %s", (ref, name) => {
  expect(nameOf(ref)).toBe(name);
});
