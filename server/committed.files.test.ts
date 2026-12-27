import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedFilesRpc, comparisonRpc } from "../shared/comparison";
import { commit, hashOf } from "../test/commits";
import { bothPaths, listFiles, plainFile } from "../test/committed";
import { canCoexist } from "../test/file-names";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { diffAlgorithm, file, setUp } from "../test/staging";
import { submodule, withSubmodule } from "../test/submodules";

const files = fc
  .uniqueArray(file, { minLength: 1, maxLength: 4, selector: ({ path }) => path })
  .filter((listed) => canCoexist(listed.map(({ path }) => path)));

test(
  "lists the files git diff lists between two commits, each once",
  async () => {
    await fc.assert(
      fc.asyncProperty(files, diffAlgorithm, async (listed, algorithm) => {
        await inRepository(async (repository) => {
          setUp(repository, listed, algorithm);

          const from = hashOf(repository, "HEAD");
          const to = commit(repository);

          const names = runGit(repository, ["diff", "--name-only", "-z", "--no-renames", from, to])
            .split("\0")
            .slice(0, -1);

          const found = await listFiles(repository, from, to);

          // git pairs a file deleted with one added as a rename, which lists only the new one.
          expect(bothPaths(found).toSorted()).toStrictEqual(names.toSorted());
          expect(found.map((listedFile) => listedFile.submodule)).not.toContain(true);
        });
      }),
      { numRuns: 30 },
    );
  },
  timeout,
);

test("lists a renamed file once, by its new path, with the path it was renamed from", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "old name", "a\nb\nc\n");
    writeFile(repository, "kept", "k\n");

    const from = commit(repository);

    runGit(repository, ["mv", "old name", "new name"]);
    writeFile(repository, "kept", "changed\n");
    writeFile(repository, "Renamed", "an added file, whose status git prints as A\n");

    const to = commit(repository);

    await expect(listFiles(repository, from, to)).resolves.toStrictEqual([
      plainFile("Renamed"),
      plainFile("kept"),
      { path: "new name", renamedFrom: "old name", submodule: false },
    ]);
  });
});

test.each(["false", "copies"])(
  "finds renames, and no copies, though diff.renames is %s",
  async (renames) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a", "a\nb\nc\n");

      const from = commit(repository);

      writeFile(repository, "copy", "a\nb\nc\n");
      writeFile(repository, "a", "a\nb\nc\nd\n");

      const copied = commit(repository);

      runGit(repository, ["mv", "a", "moved"]);

      const to = commit(repository);

      runGit(repository, ["config", "diff.renames", renames]);

      await expect(listFiles(repository, from, copied)).resolves.toStrictEqual([
        plainFile("a"),
        plainFile("copy"),
      ]);
      await expect(listFiles(repository, copied, to)).resolves.toStrictEqual([
        { path: "moved", renamedFrom: "a", submodule: false },
      ]);
    });
  },
);

test("lists every file of a commit as new, from no commit", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    writeFile(repository, "d/four words in it", "b\n");

    const to = commit(repository);

    await expect(listFiles(repository, null, to)).resolves.toStrictEqual([
      plainFile("a"),
      plainFile("d/four words in it"),
    ]);
  });
});

test("lists a submodule a commit adds, moves to another commit or removes as one", async () => {
  await withSubmodule(async (repository) => {
    const added = hashOf(repository, "HEAD");

    const addedFiles = [
      plainFile(".gitmodules"),
      { path: "sub", renamedFrom: null, submodule: true },
    ];

    await expect(listFiles(repository, null, added)).resolves.toStrictEqual(addedFiles);

    writeFile(repository, "sub/d/s", "changed\n");
    runGit(`${repository}/sub`, ["commit", "--quiet", "--all", "--message", "Change"]);

    const moved = commit(repository);

    await expect(listFiles(repository, added, moved)).resolves.toStrictEqual([
      { path: "sub", renamedFrom: null, submodule: true },
    ]);

    submodule(repository, ["deinit", "--quiet", "--force", "sub"]);
    runGit(repository, ["rm", "--quiet", "--force", "sub"]);

    const removed = commit(repository);

    await expect(listFiles(repository, moved, removed)).resolves.toStrictEqual(addedFiles);
  });
});

test.each(["--output=x", "HEAD", "refs/heads/main", "", "--abc", "abc --x"])(
  "takes only a hash for a commit, not %j",
  (to) => {
    expect(committedFilesRpc.input.safeParse({ directory: "/", from: null, to }).success).toBe(
      false,
    );
  },
);

test.each([
  ["the worktree", "worktree", true],
  ["the default base", "default", true],
  ["a branch's full name", "refs/heads/main", true],
  ["a hash", "a1b2c3d", true],
  ["nothing", null, false],
  ["what an option would read as a full name", "--refs/heads/main", false],
  ["a branch's short name", "main", false],
])("takes %s for a base or a head picked: %j", (_, picked, taken) => {
  expect(
    comparisonRpc.input.safeParse({
      directory: "/",
      base: picked,
      head: picked,
      bases: {},
      pullRequest: null,
      pullCommits: null,
    }).success,
  ).toBe(taken);
});
