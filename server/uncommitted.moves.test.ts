import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, hashOf } from "../test/commits";
import { plainFile, readFileDiff } from "../test/committed";
import { canCoexist, filePath } from "../test/file-names";
import { everyVersion, renamedThenMoved, stagedThenMoved } from "../test/moved";
import { inRepository, runGit, timeout, worktreeFile, writeFile } from "../test/repository";
import { diffAlgorithm } from "../test/staging";
import { keptLines, linesOf } from "../test/uncommitted";

type Review = Awaited<ReturnType<typeof readFileDiff>>["review"];

// Each of the lines HEAD has of the file that the review numbers in the worktree, with the line the
// worktree has at that number, in the file at the path the review numbers it at.
function keptIn(repository: string, head: Buffer, review: Review): (string | undefined)[][] {
  if (review === undefined) {
    return [];
  }

  return keptLines(
    linesOf(head, false),
    linesOf(worktreeFile(repository, review.path), false),
    review.staged ?? [],
    review.unstaged ?? [],
  );
}

test(
  "a committed file moved without git once it's staged, or once the index renames it, numbers each of HEAD's lines it numbers in the worktree as the same line there, in the file it's moved to",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(filePath, { minLength: 3, maxLength: 3 }).filter(canCoexist),
        everyVersion,
        fc.constantFrom(stagedThenMoved, renamedThenMoved),
        diffAlgorithm,
        async (paths, versions, move, algorithm) => {
          await inRepository(async (repository) => {
            const [path = ""] = paths;

            runGit(repository, ["config", "diff.algorithm", algorithm]);
            writeFile(repository, path, versions.head);
            commit(repository);
            move(repository, paths, versions);

            const { review } = await readFileDiff({
              directory: repository,
              from: null,
              to: hashOf(repository, "HEAD"),
              file: plainFile(path),
              commentable: true,
            });

            const kept = keptIn(repository, versions.head, review);

            expect(review).toBeDefined();
            expect(kept.map(([line]) => line)).toStrictEqual(kept.map(([, now]) => now));
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);
