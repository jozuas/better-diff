import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchAt, commit, hashOf, startOn } from "../test/commits";
import { fileVersions } from "../test/file-contents";
import { canCoexist, filePath } from "../test/file-names";
import { changedSince, fromReview, rebase, reviewedAt } from "../test/posted-review";
import { put } from "../test/pulled";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { gitDirectory, reviewedDirectory } from "../test/snapshots";
import { writeVersion } from "../test/staging";

// Forty lines, so that git finds the file again once it's renamed, some of them changed.
function forty(changed: Readonly<Record<number, string>> = {}): string {
  return Array.from({ length: 40 }, (_, at) => `${changed[at + 1] ?? `line ${at + 1}`}\n`).join("");
}

// A file only the pull request changes, or one only the base does, which it had already, as each has it
// before, as it's reviewed or once the base has moved, and after that.
const file = fc
  .record({ path: filePath, versions: fileVersions, isBases: fc.boolean() })
  .filter(
    ({ versions, isBases }) =>
      !isBases || (versions.head !== undefined && versions.index !== undefined),
  )
  .map(({ path, versions: { head: before, index: moved, worktree }, isBases }) => ({
    path,
    isBases,
    before,
    moved,
    after: isBases ? moved : worktree,
  }));

const files = fc
  .uniqueArray(file, { minLength: 1, maxLength: 5, selector: ({ path }) => path })
  .filter((all) => canCoexist(all.map(({ path }) => path)));

// How the pull request's branch, `branch`, comes to have what its base has, before it changes files.
const brought = fc.constantFrom(
  (repository: string) => {
    branchAt(repository, "branch");
  },
  (repository: string) => {
    runGit(repository, ["checkout", "--quiet", "branch"]);
    runGit(repository, ["merge", "--quiet", "--no-edit", "main"]);
  },
);

// Whether what it changes then is committed.
const finished = fc.constantFrom(commit, () => {});

type File = typeof files extends fc.Arbitrary<(infer T)[]> ? T : never;

function write(
  repository: string,
  all: readonly File[],
  version: "before" | "moved" | "after",
): void {
  for (const each of all) {
    writeVersion(repository, each.path, each[version]);
  }
}

test(
  "what's changed since a review on GitHub is what the pull request has changed since, not what its base has, once it's rebased, or the base merged into it",
  async () => {
    await fc.assert(
      fc.asyncProperty(files, brought, finished, async (all, bring, finish) => {
        const pulls = all.filter(({ isBases }) => !isBases);

        await inRepository(async (repository) => {
          startOn(repository, "main");
          write(repository, all, "before");
          commit(repository);
          branchAt(repository, "branch");
          write(repository, pulls, "moved");

          const reviewed = commit(repository);

          runGit(repository, ["checkout", "--quiet", "main"]);
          write(
            repository,
            all.filter(({ isBases }) => isBases),
            "moved",
          );
          commit(repository);

          bring(repository);
          write(repository, all, "after");
          finish(repository);

          const changed = pulls.filter(
            ({ moved, after }) => moved?.toString("latin1") !== after?.toString("latin1"),
          );

          const since = await changedSince(repository, reviewed);

          expect(since?.toSorted()).toStrictEqual(changed.map(({ path }) => path).toSorted());
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);

test("what's changed since a review of the commit that's checked out is what isn't committed", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n", b: "b\n" }, { a: "changed\n" });

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual([]);

    writeFile(repository, "b", "changed\n");

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual(["b"]);
  });
});

test("what's changed since a review of a commit that's been amended since is what the one in its place changes of it", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(
      repository,
      { a: "a\n", b: "b\n", c: "c\n" },
      { a: "changed\n", b: "changed\n" },
    );

    branchAt(repository, "branch", "main");
    put(repository, { a: "changed\n", b: "changed again\n" });
    commit(repository);

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual(["b"]);
  });
});

test("nothing's changed since a review of a commit that isn't checked out yet, though those before it are, but what isn't committed", async () => {
  await inRepository(async (repository) => {
    const behind = reviewedAt(repository, { a: "a\n", b: "b\n" }, { a: "changed\n" });

    writeFile(repository, "a", "changed again\n");

    const reviewed = commit(repository);

    branchAt(repository, "branch", behind);

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual([]);

    writeFile(repository, "b", "changed\n");

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual(["b"]);
  });
});

test("what the pull request's branch has dropped of a commit since it was reviewed has changed since", async () => {
  await inRepository(async (repository) => {
    const kept = reviewedAt(repository, { a: "a\n", b: "b\n" }, { a: "changed\n" });

    writeFile(repository, "b", "dropped since\n");

    const reviewed = commit(repository);

    branchAt(repository, "branch", kept);

    await expect(changedSince(repository, reviewed, kept)).resolves.toStrictEqual(["b"]);
    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual([]);
  });
});

test("what the base has changed of a file the pull request changes too isn't shown, but where both changed the same lines", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(
      repository,
      { a: forty() },
      { a: forty({ 5: "ours", 30: "reviewed" }) },
    );

    rebase(
      repository,
      { a: forty({ 5: "theirs", 20: "theirs" }) },
      { a: forty({ 5: "both", 20: "theirs", 30: "reviewed" }) },
    );

    await expect(fromReview(repository, reviewed, "a")).resolves.toBe(
      forty({ 5: "ours", 20: "theirs", 30: "reviewed" }),
    );
  });
});

test("a file only one of the pull request and its base deleted, while the other changed it, is as it was reviewed", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(
      repository,
      { "deleted in both": "a\n", "é\tdeleted": "a\n", "é\tkept": "a\n" },
      { "deleted in both": undefined, "é\tdeleted": undefined, "é\tkept": "reviewed\n" },
    );

    rebase(
      repository,
      { "deleted in both": undefined, "é\tdeleted": "theirs\n", "é\tkept": undefined },
      { "é\tdeleted": undefined, "é\tkept": "reviewed\nsince\n" },
    );

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual(["é\tkept"]);
    await expect(fromReview(repository, reviewed, "é\tkept")).resolves.toBe("reviewed\n");
  });
});

test("a file the pull request renames, or adds to a directory, that its base changes, or renames, is as the review has it there, whatever the user's config says of renames", async () => {
  await inRepository(async (repository) => {
    for (const setting of ["merge.renames", "merge.directoryRenames", "diff.renames"]) {
      runGit(repository, ["config", setting, "false"]);
    }

    const other = "other\n".repeat(40);

    const reviewed = reviewedAt(
      repository,
      { a: forty(), "in/b": other },
      { a: undefined, renamed: forty(), "in/new": "new\n" },
    );

    rebase(
      repository,
      { a: forty({ 5: "theirs" }), "in/b": undefined, "moved/b": other },
      { a: undefined, renamed: forty({ 5: "theirs" }), "moved/new": "new\n" },
    );

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual([]);
  });
});

test("what's still being written of a review, as it's read for another client, isn't read from", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n" }, { a: "changed\n" });
    const writing = join(repository, ".git", "better-diff", "reviewed", `${Date.now()}-AbCdEf`);

    mkdirSync(writing, { recursive: true });
    writeFileSync(join(writing, `posted-${reviewed}-${hashOf(repository, "main")}`), "");

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual([]);
  });
});

test("reading what's changed since a review on GitHub leaves the repository as it is, and keeps what it goes from once", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: forty(), b: "b\n" }, { a: "reviewed\n" });

    rebase(repository, { a: forty({ 5: "theirs" }), b: "theirs\n" }, { a: "since\n" });

    const before = gitDirectory(repository);

    await changedSince(repository, reviewed);

    const kept = reviewedDirectory(repository);

    writeFile(repository, "a", "since then\n");

    await expect(changedSince(repository, reviewed)).resolves.toStrictEqual(["a"]);
    expect(gitDirectory(repository)).toStrictEqual(before);
    expect(reviewedDirectory(repository)).toStrictEqual(kept);
  });
});
