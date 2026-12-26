import { rmSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { lines, pulled } from "../test/pulled";
import { inRepository, runGit } from "../test/repository";
import { listPullFiles, readPullRows } from "./pull-diff";
import { linesAt } from "./version-lines";

// Has the repository lose what the commit has at the path.
function lose(repository: string, commit: string, path: string): void {
  const hash = runGit(repository, ["rev-parse", `${commit}:${path}`]).trim();

  rmSync(join(repository, ".git", "objects", hash.slice(0, 2), hash.slice(2)));
}

test("a file whose version the repository has lost has no lines that can be read, nor rows of a pull request's diff, and the others have theirs", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(
      repository,
      { "a.txt": lines(3), "b.txt": lines(3) },
      { "a.txt": lines(4), "b.txt": lines(5) },
    );

    lose(repository, head, "b.txt");

    const diff = { from: base, to: head };
    const rows = await readPullRows(repository, diff, await listPullFiles(repository, diff));

    await expect(linesAt(repository, head, ["a.txt", "b.txt", "gone.txt"])).resolves.toStrictEqual(
      new Map([
        ["a.txt", ["1", "2", "3", "4"]],
        ["b.txt", null],
      ]),
    );
    expect([...rows.keys()]).toStrictEqual(["a.txt"]);
  });
});
