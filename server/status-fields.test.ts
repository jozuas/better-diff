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
