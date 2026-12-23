import { expect, test } from "vitest";

import { commit } from "../test/commits";
import { bothPaths, listFiles, readFileDiff, readFileDiffs } from "../test/committed";
import { tenLines } from "../test/renames";
import { deleteFile, inRepository, runGit, writeFile } from "../test/repository";
import { keep, treeNow } from "../test/snapshots";
import { batchedFiles } from "./batches";
import { countCommitted } from "./committed";
import { storesFrom } from "./snapshots";

const changed = tenLines.replace("4\n", "changed\n");

// Writes files as a review has them, none of which is committed, or staged but one.
function writeReviewed(repository: string): void {
  writeFile(repository, "changed", tenLines);
  writeFile(repository, "deleted", "deleted\n");
  writeFile(repository, "indented", "one\n");
  writeFile(repository, "moved from", `${tenLines}moved\n`);
  writeFile(repository, "moved and changed from", `${tenLines}moved and changed\n`);
  writeFile(repository, "staged", "one\n");
  runGit(repository, ["add", "staged"]);
}

// Changes the files, each in another way.
function changeSince(repository: string): void {
  writeFile(repository, "changed", changed);
  deleteFile(repository, "deleted");
  writeFile(repository, "indented", "\tone\n");
  deleteFile(repository, "moved from");
  writeFile(repository, "moved to", `${tenLines}moved\n`);
  deleteFile(repository, "moved and changed from");
  writeFile(repository, "moved and changed to", `${changed}moved and changed\n`);
  writeFile(repository, "new", "new\n");
  writeFile(repository, "staged", "two\n");
}

interface Reading {
  hideWhitespace: boolean;
  entire: boolean;
}

// All that's read of what differs between the two in the repository: the files, how many there are
// and how many lines they add and remove, and each one's diff, on its own and read together.
async function readAll(
  directory: string,
  from: string,
  to: string,
  { hideWhitespace, entire }: Reading,
) {
  const files = await listFiles(directory, from, to);

  const [counts, together, ...each] = await Promise.all([
    countCommitted({ directory, from, to }),
    readFileDiffs({ directory, from, to, files, hideWhitespace }),
    ...files.map(async (file) => {
      const diff = await readFileDiff({ directory, from, to, file, hideWhitespace, entire });

      return diff;
    }),
  ]);

  return { files, counts, together, each };
}

test.each<Reading>([
  { hideWhitespace: false, entire: false },
  { hideWhitespace: true, entire: false },
  { hideWhitespace: false, entire: true },
])(
  "reads what changed since the worktree was kept as it reads the same changes committed: %o",
  async (reading) => {
    await inRepository(async (repository) => {
      commit(repository);
      writeReviewed(repository);

      const kept = await keep(repository);

      changeSince(repository);

      const now = String(await treeNow(repository, kept));
      const since = await readAll(repository, kept, now, reading);

      await inRepository(async (committed) => {
        writeReviewed(committed);

        const from = commit(committed);

        changeSince(committed);

        const expected = await readAll(committed, from, commit(committed), reading);

        expect(bothPaths(expected.files)).toHaveLength(9);
        expect(since).toStrictEqual(expected);
      });
    });
  },
);

test("the diffs of several files changed since are read together, with what only the worktree reviewed and the worktree since have", async () => {
  await inRepository(async (repository) => {
    commit(repository);
    writeReviewed(repository);

    const kept = await keep(repository);

    changeSince(repository);

    const now = String(await treeNow(repository, kept));

    const files = ["changed", "deleted", "new"].map((path) => ({
      path,
      listing: {
        original: undefined,
        untracked: false,
        intentToAdd: false,
        repository: undefined,
      },
    }));

    const read = await batchedFiles(repository, files, {
      options: [kept, now],
      alternates: await storesFrom(repository, kept),
    });

    expect([...read.keys()].toSorted()).toStrictEqual(["changed", "deleted", "new"]);
  });
});
