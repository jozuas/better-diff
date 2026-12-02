import { expect, test } from "vitest";

import { inRepository, runGit, writeFile } from "../test/repository";
import { readStatus } from "./changes";
import { listingsOf } from "./grouping";
import { changesOnSide, otherChanges } from "./uncommitted";

// A repository with the file `a` partly staged, `b` only changed in the worktree, `c` only staged,
// and `d` untracked.
function changed(repository: string): void {
  for (const path of ["a", "b", "c"]) {
    writeFile(repository, path, "1\n");
  }

  runGit(repository, ["add", "a", "b", "c"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add"]);

  for (const path of ["a", "c"]) {
    writeFile(repository, path, "2\n");
  }

  runGit(repository, ["add", "a", "c"]);

  for (const path of ["a", "b", "d"]) {
    writeFile(repository, path, "3\n");
  }
}

test("a file has changes on a side only where git status lists it in that side's groups, and of several files, only those have their changes there read", async () => {
  await inRepository(async (repository) => {
    changed(repository);

    const entries = await readStatus(repository);
    const listings = listingsOf(entries, ["a", "b", "c", "d"]);

    const [staged, unstaged] = await Promise.all([
      changesOnSide(repository, listings, "staged", false),
      changesOnSide(repository, listings, "unstaged", false),
    ]);

    expect([...staged.keys()]).toStrictEqual(["a", "c"]);
    expect([...unstaged.keys()]).toStrictEqual(["a", "b", "d"]);
    expect(staged.get("a")?.diff.toString()).toContain("+2");
    expect(unstaged.get("a")?.diff.toString()).toContain("+3");
  });
});

test("a file's changes on the other side are read where it has some there, and else there are none, without reading them", async () => {
  await inRepository(async (repository) => {
    changed(repository);

    const entries = await readStatus(repository);

    function listed(path: string) {
      return entries.filter((entry) => entry.path === path);
    }

    const [partly, unstaged] = await Promise.all([
      otherChanges(repository, listed("a"), "a", "unstaged"),
      otherChanges(repository, listed("b"), "b", "unstaged"),
    ]);

    expect(partly?.diff.toString()).toContain("+2");
    expect(unstaged).toBeUndefined();
  });
});
