import { expect, test } from "vitest";

import { commit } from "../test/commits";
import { inRepository, runGit, writeFile } from "../test/repository";
import { statusAtHead } from "./changes";

test("git status's files with merge conflicts are each listed by its whole path, and no other file is", async () => {
  await inRepository(async (repository) => {
    const path = "a file with merge conflicts.txt";

    writeFile(repository, path, "one\n");
    writeFile(repository, "changed file.txt", "one\n");
    commit(repository, "Start");
    runGit(repository, ["checkout", "--quiet", "-b", "other"]);
    writeFile(repository, path, "two\n");
    commit(repository, "Other");
    runGit(repository, ["checkout", "--quiet", "-"]);
    writeFile(repository, path, "three\n");
    commit(repository, "Ours");

    expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("Command failed");

    writeFile(repository, "changed file.txt", "two\n");
    writeFile(repository, "new file.txt", "one\n");

    const { unmerged, entries } = await statusAtHead(repository);

    expect(unmerged).toStrictEqual([path]);
    expect(entries.map((entry) => entry.path).toSorted()).toStrictEqual([
      "changed file.txt",
      "new file.txt",
    ]);
  });
});

// Leaves the repository in a merge with conflicts in the file at the path.
function conflictIn(repository: string, path: string): void {
  writeFile(repository, path, "one\n");
  commit(repository, "Start");
  runGit(repository, ["checkout", "--quiet", "-b", "other"]);
  writeFile(repository, path, "two\n");
  commit(repository, "Other");
  runGit(repository, ["checkout", "--quiet", "-"]);
  writeFile(repository, path, "three\n");
  commit(repository, "Ours");

  expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("Command failed");
}

test.each(["u x", "u 1 2 3 4 5 6 7 8 9 a path.txt"])(
  "a file renamed from %j, which git status lists as a file with merge conflicts starts, has none",
  async (original) => {
    await inRepository(async (repository) => {
      writeFile(repository, original, "one\ntwo\nthree\n");
      commit(repository, "Start");
      runGit(repository, ["mv", original, "renamed"]);

      const { unmerged, entries } = await statusAtHead(repository);

      expect(unmerged).toStrictEqual([]);
      expect(entries).toMatchObject([{ path: "renamed", original }]);
    });
  },
);

test("a file with merge conflicts is listed after a file renamed from a path that starts as a renamed file's does", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "2 x", "one\ntwo\nthree\n");
    conflictIn(repository, "z conflicts.txt");
    runGit(repository, ["mv", "2 x", "y renamed"]);

    const { unmerged, entries } = await statusAtHead(repository);

    expect(unmerged).toStrictEqual(["z conflicts.txt"]);
    expect(entries).toMatchObject([{ path: "y renamed", original: "2 x" }]);
  });
});
