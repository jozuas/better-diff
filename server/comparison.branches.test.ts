import { basename, join } from "node:path";

import { expect, test } from "vitest";

import { branchesRpc } from "../shared/comparison";
import { commit, remoteBranch, startOn } from "../test/commits";
import { keepPaseoBase } from "../test/comparison";
import { inDirectory, inRepository, runGit, writeFile } from "../test/repository";
import { listChanges, readVersion } from "./changes";
import { listBranches } from "./comparison";

test("lists the branches, local and remote, the most recently committed to first", async () => {
  await inRepository(async (repository) => {
    await inDirectory(async (directory) => {
      startOn(repository, "main");

      const oldest = commit(repository, "Oldest", { committed: 1000 });
      const newest = commit(repository, "Newest é", { committed: 3000 });

      // Its name comes before main's, though it was committed to before.
      runGit(repository, ["checkout", "--quiet", "-b", "a-middle", oldest]);

      const middle = commit(repository, "Middle", { committed: 2000 });

      remoteBranch(repository, "origin/main", oldest);
      runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
      runGit(repository, ["tag", "v1", oldest]);
      runGit(repository, ["worktree", "add", "--quiet", join(directory, "elsewhere"), "main"]);

      const listed = await listBranches(branchesRpc.input.parse({ directory: repository }));

      expect(branchesRpc.output.parse(listed)).toStrictEqual({
        branches: [
          {
            ref: "refs/heads/main",
            name: "main",
            commit: newest,
            subject: "Newest é",
            committed: 3000,
            worktree: "elsewhere",
          },
          {
            ref: "refs/heads/a-middle",
            name: "a-middle",
            commit: middle,
            subject: "Middle",
            committed: 2000,
            worktree: basename(repository),
          },
          {
            ref: "refs/remotes/origin/main",
            name: "origin/main",
            commit: oldest,
            subject: "Oldest",
            committed: 1000,
            worktree: null,
          },
        ],
      });
    });
  });
});

test("lists no branch in a repository without a commit", async () => {
  await inRepository(async (repository) => {
    await expect(listBranches({ directory: repository })).resolves.toStrictEqual({ branches: [] });
  });
});

// The version the changes are at, which listing them and reading it give the same.
async function versionOf(repository: string): Promise<string> {
  const [{ version: listed }, { version }] = await Promise.all([
    listChanges({ directory: repository }),
    readVersion({ directory: repository }),
  ]);

  expect(listed).toBe(version);

  return version;
}

// What moves HEAD, a branch or the base Paseo keeps, each leaving git status as it was.
const moves: [string, (repository: string, first: string) => void][] = [
  ["a commit", (repository) => void commit(repository, "Second")],
  [
    "an amended commit",
    (repository) =>
      void runGit(repository, ["commit", "--quiet", "--amend", "--allow-empty", "-m", "Amended"]),
  ],
  ["HEAD detached", (repository) => void runGit(repository, ["checkout", "--quiet", "--detach"])],
  [
    "a remote branch fetched",
    (repository, first) => void runGit(repository, ["update-ref", "refs/remotes/origin/x", first]),
  ],
  [
    "a branch made",
    (repository, first) => void runGit(repository, ["update-ref", "refs/heads/other", first]),
  ],
  [
    "a remote's HEAD naming another branch",
    (repository) =>
      void runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/heads/main"]),
  ],
  [
    "another base kept by Paseo",
    (repository) => {
      keepPaseoBase(repository, "refs/heads/other");
    },
  ],
];

test.each(moves)("changes the version with %s", async (_, move) => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    startOn(repository, "main");

    const first = commit(repository, "First");

    keepPaseoBase(repository, "refs/heads/main");

    const before = await versionOf(repository);

    move(repository, first);

    await expect(versionOf(repository)).resolves.not.toBe(before);
  });
});

test("keeps the version as a tag is made, which names no branch a tab compares", async () => {
  await inRepository(async (repository) => {
    const first = commit(repository, "First");
    const before = await versionOf(repository);

    runGit(repository, ["tag", "v1", first]);

    await expect(versionOf(repository)).resolves.toBe(before);
  });
});

test("changes the version as a remote's HEAD names another branch at the same commit", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const first = commit(repository, "First");

    remoteBranch(repository, "origin/main", first);
    remoteBranch(repository, "origin/trunk", first);
    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);

    const before = await versionOf(repository);

    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);

    await expect(versionOf(repository)).resolves.not.toBe(before);
  });
});
