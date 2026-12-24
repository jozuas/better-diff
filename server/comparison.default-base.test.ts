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

// Where each of them comes from, as the comparison says it.
const candidatesFrom = ["paseo", "remote", "usual", "usual", "usual", "usual"];

test.each(
  baseCandidates.map(
    (first, index) => [first, candidatesFrom[index], baseCandidates.slice(index)] as const,
  ),
)(
  "takes %s for the default base, the first of them the repository has, and says where it comes from: %s",
  async (first, from, branches) => {
    await inRepository(async (repository) => {
      withCandidates(repository, branches);

      const comparison = await compare(repository);

      expect(comparison.defaultBase).toStrictEqual({
        name: first.replace(/^refs\/(?:heads|remotes)\//u, ""),
        ref: first,
        commit: hashOf(repository, first),
      });
      expect(comparison.defaultFrom).toBe(from);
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
  ["without a version", JSON.stringify({ baseRef: baseCandidates[0] })],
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

test.each([
  ["as version 1 has it", { version: 1, baseRefName: "master", baseRef: "refs/heads/master" }],
  ["as version 2 has it", { version: 2, baseRefName: "main", baseRef: "refs/heads/master" }],
  ["by its name alone, as version 1 has it", { version: 1, baseRefName: "master" }],
  ["by its name alone, as version 2 has it", { version: 2, baseRefName: "master" }],
])("takes the base Paseo keeps %s for the default base", async (_, kept) => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);
    keepForPaseo(repository, JSON.stringify(kept));

    await expect(compare(repository)).resolves.toMatchObject({
      defaultBase: { ref: "refs/heads/master" },
    });
  });
});

test("takes the local branch for the base Paseo keeps by its name alone, as a remote's has it too", async () => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);
    keepForPaseo(repository, JSON.stringify({ version: 1, baseRefName: "main" }));

    await expect(compare(repository)).resolves.toMatchObject({
      defaultBase: { ref: "refs/heads/main" },
    });
  });
});

test("takes a branch of a remote other than origin that Paseo keeps by the name it was picked by for the default base", async () => {
  await inRepository(async (repository) => {
    withCandidates(repository, baseCandidates);
    remoteBranch(repository, "upstream/main");
    keepForPaseo(repository, JSON.stringify({ version: 1, baseRef: "upstream/main" }));

    await expect(compare(repository)).resolves.toMatchObject({
      defaultBase: { ref: "refs/remotes/upstream/main" },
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
