import { assert, expect, test } from "vitest";

import { hashOf } from "../test/commits";
import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import { uncommittedOf, uncommittedSince } from "./uncommitted";
import type { UncommittedRead } from "./uncommitted";

// The entries git status lists files in now, and the changes of `a.txt` on each side, as they say.
async function readNow(repository: string): Promise<UncommittedRead> {
  const read = await uncommittedSince(repository, hashOf(repository, "HEAD"), ["a.txt"], false);

  assert(read !== undefined);

  return read;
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
