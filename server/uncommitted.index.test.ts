import { expect, test } from "vitest";

import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import { readStatus } from "./changes";
import { listingsOf } from "./grouping";
import { changesOnSide, uncommittedOf } from "./uncommitted";

// The entries git status lists files in now, and the changes of `a.txt` on each side, as they say.
async function readNow(repository: string) {
  const entries = await readStatus(repository);
  const listings = listingsOf(entries, ["a.txt"]);

  const [staged, unstaged] = await Promise.all([
    changesOnSide(repository, listings, "staged", false),
    changesOnSide(repository, listings, "unstaged", false),
  ]);

  return { entries, staged, unstaged };
}

// Stages the text as `a.txt`, and leaves the worktree's `a.txt` as `c`.
function stage(repository: string, text: string): void {
  writeFile(repository, "a.txt", text);
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "c\n");
}

test("a committed file isn't numbered by uncommitted diffs read of other lines of the index than git status listed it with, as once another program stages it after git status", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "a\n");
    commitAll(repository);
    stage(repository, "b\n");

    const before = await readNow(repository);

    stage(repository, "B\n");

    const after = await readNow(repository);

    expect(uncommittedOf(after, "a.txt")).toMatchObject({ review: { path: "a.txt" } });
    expect(uncommittedOf({ ...after, entries: before.entries }, "a.txt")).toBeUndefined();
  });
});
