import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, hashOf } from "../test/commits";
import { plainFile, readFileDiff } from "../test/committed";
import { fileVersions } from "../test/file-contents";
import type { FileVersions } from "../test/file-contents";
import { canCoexist, filePath } from "../test/file-names";
import {
  deleteFile,
  inRepository,
  runGit,
  timeout,
  worktreeFile,
  writeFile,
} from "../test/repository";
import { diffAlgorithm } from "../test/staging";
import { keptLines, linesOf } from "../test/uncommitted";

// A file's versions in HEAD, in the index and in the worktree, each of which has the file.
type Versions = { [Tree in keyof FileVersions]: Buffer };

const everyVersion = fileVersions.filter(
  (versions): versions is Versions =>
    versions.head !== undefined && versions.index !== undefined && versions.worktree !== undefined,
);

// Has the file HEAD has at the first of the paths staged as the index's version, and then moved
// without git to the second, as the worktree's version, and gives the path the worktree has it at.
function stagedThenMoved(repository: string, paths: readonly string[], versions: Versions): string {
  const [from = "", to = ""] = paths;

  writeFile(repository, from, versions.index);
  runGit(repository, ["add", "--", from]);
  deleteFile(repository, from);
  writeFile(repository, to, versions.worktree);

  return to;
}

// Has the file HEAD has at the first of the paths renamed in the index to the second, as the index's
// version, and then moved again without git to the third, as the worktree's version, and gives the
// path the worktree has it at.
function renamedThenMoved(
  repository: string,
  paths: readonly string[],
  versions: Versions,
): string {
  const [from = "", renamed = "", to = ""] = paths;

  deleteFile(repository, from);
  writeFile(repository, renamed, versions.index);
  runGit(repository, ["add", "--all", "--", from, renamed]);
  deleteFile(repository, renamed);
  writeFile(repository, to, versions.worktree);

  return to;
}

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
