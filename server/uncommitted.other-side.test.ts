import { expect, test } from "vitest";

import { inRepository, runGit, writeFile } from "../test/repository";
import { readStatus } from "./changes";
import { changesOf } from "./file-changes";
import { listingsOf } from "./grouping";
import { changesOnSide, readOtherSide } from "./uncommitted";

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

test("a file's own changes on a side are given with those on the other, where it has some there, and with the entries git status lists it in", async () => {
  await inRepository(async (repository) => {
    changed(repository);

    const entries = await readStatus(repository);
    const onBothSides = await readOtherSide(repository, entries, ["a", "b"], "unstaged", false);
    const own = await changesOf(repository, "a", "unstaged", false);
    const partly = onBothSides("a", own);
    const unstaged = onBothSides("b", own);

    expect(partly.changes.unstaged).toBe(own);
    expect(partly.changes.staged?.diff.toString()).toContain("+2");
    expect(partly.listed.map(({ path }) => path)).toStrictEqual(["a"]);
    expect(unstaged.changes).toStrictEqual({ staged: undefined, unstaged: own });
    expect(unstaged.listed.map(({ path }) => path)).toStrictEqual(["b"]);
  });
});
