import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit } from "../test/commits";
import { bothPaths, listFiles } from "../test/committed";
import { fileVersions } from "../test/file-contents";
import { canCoexist, filePath } from "../test/file-names";
import { inRepository, runGit, timeout } from "../test/repository";
import { keep, treeNow } from "../test/snapshots";
import { writeVersion } from "../test/staging";
import type { File } from "../test/staging";

// A file as committed before the review, its HEAD version, as reviewed, its index version, staged
// or not, and as it is since, its worktree version.
interface Reviewed extends File {
  staged: boolean;
}

const files: fc.Arbitrary<Reviewed[]> = fc
  .uniqueArray(fc.record({ path: filePath, versions: fileVersions, staged: fc.boolean() }), {
    minLength: 1,
    maxLength: 4,
    selector: ({ path }) => path,
  })
  .filter((listed) => canCoexist(listed.map(({ path }) => path)));

function write(repository: string, listed: readonly File[], version: keyof File["versions"]): void {
  for (const { path, versions } of listed) {
    writeVersion(repository, path, versions[version]);
  }
}

// Stages those of the files that are staged as reviewed, but for one git knows nothing of.
function stage(repository: string, listed: readonly Reviewed[]): void {
  for (const { path, versions, staged } of listed) {
    if (staged && (versions.head ?? versions.index) !== undefined) {
      runGit(repository, ["add", "--all", "--", path]);
    }
  }
}

function commitIf(repository: string, committed: boolean): void {
  if (committed) {
    commit(repository);
  }
}

// The paths of the files whose content since isn't what it was as reviewed.
function differing(listed: readonly File[]): string[] {
  return listed.flatMap(({ path, versions: { index, worktree } }) =>
    index?.toString("latin1") === worktree?.toString("latin1") ? [] : [path],
  );
}

test(
  "lists the files that differ from the worktree reviewed, committed, staged, untracked or not",
  async () => {
    await fc.assert(
      fc.asyncProperty(files, fc.boolean(), fc.boolean(), async (listed, before, after) => {
        await inRepository(async (repository) => {
          write(repository, listed, "head");
          commit(repository);
          write(repository, listed, "index");
          stage(repository, listed);

          const kept = await keep(repository);

          commitIf(repository, before);
          write(repository, listed, "worktree");
          commitIf(repository, after);

          const now = await treeNow(repository, kept);
          const changed = await listFiles(repository, kept, String(now));

          expect(bothPaths(changed).toSorted()).toStrictEqual(differing(listed).toSorted());
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);
