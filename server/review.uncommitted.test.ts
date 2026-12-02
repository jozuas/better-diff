import { expect, test } from "vitest";

import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import type { Side } from "../test/staging";
import { readStatus } from "./changes";
import { changesIn } from "./file-changes";
import { reviewIn } from "./review";

// A repository with the file `a` partly staged.
function partlyStaged(repository: string): void {
  writeFile(repository, "a", "a\n");
  commitAll(repository);
  writeFile(repository, "a", "b\n");
  runGit(repository, ["add", "a"]);
  writeFile(repository, "a", "c\n");
}

// The entries git status lists `a` in now, and its changes on the side, as they say.
async function readNow(repository: string, side: Side) {
  const entries = await readStatus(repository);
  const listed = entries.filter((entry) => entry.path === "a");
  const changes = await changesIn(repository, listed, "a", side);

  return { listed, changes };
}

const oneLineChanged = [
  { oldStart: 1, newStart: 1, lines: [{ kind: "removed" }, { kind: "added" }] },
];

test("the lines HEAD has of a file are numbered by the hunks of its staged diff and of its unstaged one, at the path given", async () => {
  await inRepository(async (repository) => {
    partlyStaged(repository);

    const { listed, changes: staged } = await readNow(repository, "staged");
    const { changes: unstaged } = await readNow(repository, "unstaged");

    expect(reviewIn("b", listed, { staged, unstaged })).toStrictEqual({
      path: "b",
      staged: oneLineChanged,
      unstaged: oneLineChanged,
    });
  });
});

test.each(["staged", "unstaged"] as const)(
  "the lines HEAD has of a file aren't numbered by its uncommitted diffs where its %s diff was read of other lines of the index than the other, as while another program stages and unstages",
  async (side) => {
    await inRepository(async (repository) => {
      partlyStaged(repository);

      const before = await readNow(repository, side);

      writeFile(repository, "a", "B\n");
      runGit(repository, ["add", "a"]);
      writeFile(repository, "a", "c\n");

      const { listed, changes: staged } = await readNow(repository, "staged");
      const { changes: unstaged } = await readNow(repository, "unstaged");
      const read = { staged, unstaged, [side]: before.changes };

      expect(reviewIn("a", listed, { staged, unstaged })).toBeDefined();
      expect(reviewIn("a", listed, read)).toBeUndefined();
    });
  },
);

test.each(["staged", "unstaged"] as const)(
  "the lines HEAD has of a file aren't numbered by its uncommitted diffs where its %s diff can't be parsed",
  async (side) => {
    await inRepository(async (repository) => {
      partlyStaged(repository);

      const { listed, changes: staged } = await readNow(repository, "staged");
      const { changes: unstaged } = await readNow(repository, "unstaged");
      const read = { staged, unstaged };
      const unparsed = Buffer.concat([read[side].diff, Buffer.from("not a line of a hunk\n")]);
      const broken = { ...read, [side]: { ...read[side], diff: unparsed } };

      expect(reviewIn("a", listed, broken)).toBeUndefined();
    });
  },
);
