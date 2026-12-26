import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { hashOf } from "../test/commits";
import { lines, meanwhile, pulled, put } from "../test/pulled";
import { inRepository, runGit, writeFile } from "../test/repository";
import { statusAtHead } from "./changes";
import { readLocalFiles } from "./local-files";

// Has each reading of git's status be counted, and gives how many there have been.
function countReadings(repository: string): () => number {
  meanwhile(repository, "status", "echo >> .git/readings", "always");

  return () => readFileSync(join(repository, ".git", "readings"), "utf8").length;
}

test("files' uncommitted changes are read once where nothing changes meanwhile, and where HEAD has no commit", async () => {
  await inRepository(async (repository) => {
    const { head } = pulled(repository, { "a.txt": lines(3) }, { "a.txt": lines(4) });
    const readings = countReadings(repository);

    writeFile(repository, "a.txt", lines(5));
    await statusAtHead(repository);

    const once = readings();

    await expect(readLocalFiles(repository, ["a.txt"], false)).resolves.toMatchObject({
      head,
      files: [{ path: "a.txt", lines: { head: ["1", "2", "3", "4"] } }],
    });
    expect(readings()).toBe(2 * once);

    runGit(repository, ["checkout", "--quiet", "--orphan", "another"]);

    await expect(readLocalFiles(repository, ["a.txt"], false)).resolves.toBeUndefined();
    expect(readings()).toBe(3 * once);
  });
});

test("files' uncommitted changes are read again where the index changes one of them as they're read", async () => {
  await inRepository(async (repository) => {
    const files = { "a.txt": lines(3), "b.txt": lines(3) };

    pulled(repository, files, {});
    put(repository, { "a.txt": lines(4), "b.txt": lines(4) });

    const staged = runGit(repository, ["hash-object", "-w", "--stdin"], lines(5)).trim();

    meanwhile(repository, "status", `git update-index --cacheinfo 100644,${staged},b.txt`);

    await expect(readLocalFiles(repository, ["a.txt", "b.txt"], false)).resolves.toMatchObject({
      head: hashOf(repository, "HEAD"),
      files: [
        { path: "a.txt", review: { staged: [], unstaged: [{}] } },
        { path: "b.txt", review: { staged: [{}], unstaged: [{}] } },
      ],
    });
  });
});
