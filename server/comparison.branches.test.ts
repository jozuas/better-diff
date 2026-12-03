import { basename, join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchesRpc } from "../shared/comparison";
import { commit, remoteBranch, startOn } from "../test/commits";
import { keepPaseoBase } from "../test/comparison";
import { inDirectory, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { listChanges } from "./changes";
import { listBranches } from "./comparison";
import { readVersion } from "./versions";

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

// The versions of what's read of the repository, the changes' as listing them gives it too.
async function versionsOf(repository: string): Promise<{ version: string; commits: string }> {
  const [{ version: listed }, versions] = await Promise.all([
    listChanges({ directory: repository }),
    readVersion({ directory: repository }),
  ]);

  expect(listed).toBe(versions.version);

  return versions;
}

// What moves HEAD, each changing what git status says.
const headMoves: [string, (repository: string) => void][] = [
  ["a commit", (repository) => void commit(repository, "Second")],
  [
    "an amended commit",
    (repository) =>
      void runGit(repository, ["commit", "--quiet", "--amend", "--allow-empty", "-m", "Amended"]),
  ],
  ["HEAD detached", (repository) => void runGit(repository, ["checkout", "--quiet", "--detach"])],
  [
    "another branch checked out at the same commit",
    (repository) => void runGit(repository, ["checkout", "--quiet", "-b", "other"]),
  ],
];

test.each(headMoves)(
  "changes the version of the commits, and of the changes, with %s",
  async (_, move) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a", "a\n");
      startOn(repository, "main");
      commit(repository, "First");

      const before = await versionsOf(repository);

      move(repository);

      const after = await versionsOf(repository);

      expect(after.commits).not.toBe(before.commits);
      expect(after.version).not.toBe(before.version);
    });
  },
);

// What moves a branch or the base Paseo keeps, each leaving git status as it was.
const branchMoves: [string, (repository: string, first: string) => void][] = [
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

test.each(branchMoves)(
  "changes the version of the commits, and not of the changes, with %s",
  async (_, move) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a", "a\n");
      startOn(repository, "main");

      const first = commit(repository, "First");

      keepPaseoBase(repository, "refs/heads/main");

      const before = await versionsOf(repository);

      move(repository, first);

      const after = await versionsOf(repository);

      expect(after.commits).not.toBe(before.commits);
      expect(after.version).toBe(before.version);
    });
  },
);

test("keeps the versions as a tag is made, which names no branch a tab compares", async () => {
  await inRepository(async (repository) => {
    const first = commit(repository, "First");
    const before = await versionsOf(repository);

    runGit(repository, ["tag", "v1", first]);

    await expect(versionsOf(repository)).resolves.toStrictEqual(before);
  });
});

test("changes the version of the commits as a remote's HEAD names another branch at the same commit", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");

    const first = commit(repository, "First");

    remoteBranch(repository, "origin/main", first);
    remoteBranch(repository, "origin/trunk", first);
    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);

    const before = await versionsOf(repository);

    runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);

    const after = await versionsOf(repository);

    expect(after.commits).not.toBe(before.commits);
  });
});

test.each([".gitattributes", "src/.gitattributes", ".mailmap"])(
  "changes the version of the commits as %s, which git reads commits by, changes, and again as it changes back",
  async (path) => {
    await inRepository(async (repository) => {
      writeFile(repository, path, "");
      commit(repository, "First");

      const before = await versionsOf(repository);

      writeFile(repository, path, "* -diff\n");

      const changed = await versionsOf(repository);

      expect(changed.commits).not.toBe(before.commits);

      writeFile(repository, path, "* text\n\n");

      const again = await versionsOf(repository);

      expect(again.commits).not.toBe(changed.commits);

      runGit(repository, ["checkout", "--quiet", "--", path]);

      await expect(versionsOf(repository)).resolves.toStrictEqual(before);
    });
  },
);

test.each([".gitattributes", "src/.gitattributes", ".mailmap"])(
  "changes the version of the commits as %s, which git reads commits by, is renamed away",
  async (path) => {
    await inRepository(async (repository) => {
      writeFile(repository, path, "* text\n");
      commit(repository, "First");

      const before = await versionsOf(repository);

      runGit(repository, ["mv", path, `${path}.old`]);

      const after = await versionsOf(repository);

      expect(runGit(repository, ["status", "--porcelain"])).toBe(`R  ${path} -> ${path}.old\n`);
      expect(after.commits).not.toBe(before.commits);
    });
  },
);

test.each(["a.txt", "src/.mailmap", "x.gitattributes", ".gitattributes/a"])(
  "keeps the version of the commits as %s, which git reads no commit by, changes, and changes that of the changes",
  async (path) => {
    await inRepository(async (repository) => {
      writeFile(repository, path, "");
      commit(repository, "First");
      writeFile(repository, path, "one\n");

      const before = await versionsOf(repository);

      writeFile(repository, path, "another\n");

      const after = await versionsOf(repository);

      expect(after.commits).toBe(before.commits);
      expect(after.version).not.toBe(before.version);
    });
  },
);

// Branches, local and remote, each at a commit of its own, several committed at the same time.
const someBranches = fc.uniqueArray(
  fc.record(
    {
      ref: fc
        .tuple(
          fc.constantFrom("refs/heads/", "refs/remotes/origin/"),
          fc.constantFrom("a", "b", "c", "d"),
        )
        .map(([kind, name]) => `${kind}${name}`),
      committed: fc.constantFrom(1000, 2000, 3000),
    },
    { noNullPrototype: true },
  ),
  { selector: ({ ref }) => ref, maxLength: 6 },
);

test(
  "lists the branches as git itself does, sorted by when they were committed to, the latest first",
  async () => {
    await fc.assert(
      fc.asyncProperty(someBranches, async (branches) => {
        await inRepository(async (repository) => {
          startOn(repository, "main");

          for (const { ref, committed } of branches) {
            runGit(repository, ["update-ref", ref, commit(repository, `On ${ref}`, { committed })]);
          }

          commit(repository, "Last", { committed: 2000 });

          const { branches: listed } = await listBranches({ directory: repository });

          const sorted = runGit(repository, [
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname) %(objectname) %(committerdate:unix) %(contents:subject)",
            "refs/heads",
            "refs/remotes",
          ]);

          expect(
            listed.map(
              ({ ref, commit: hash, committed, subject }) =>
                `${ref} ${hash} ${committed} ${subject}\n`,
            ),
          ).toStrictEqual(sorted.split(/(?<=\n)/u));
        });
      }),
      { numRuns: 20 },
    );
  },
  timeout,
);
