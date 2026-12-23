import { readdirSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Mark } from "../shared/review";
import type { FileVersions } from "../test/file-contents";
import {
  commitAll,
  deleteFile,
  inRepository,
  makeExecutable,
  runGit,
  timeout,
  writeFile,
  writeSymlink,
} from "../test/repository";
import { keep, markAs, readMarked } from "../test/snapshots";
import { diffAlgorithm, file, setUp } from "../test/staging";
import { withSubmodule } from "../test/submodules";
import { readDiff } from "./diff";

const unstaged = { side: "unstaged", hideWhitespace: false } as const;
const staged = { side: "staged", hideWhitespace: false } as const;

// The files at the paths as they are, marked in their diffs that go to what's given.
async function marksOf(
  directory: string,
  paths: readonly string[],
  to: Parameters<typeof markAs>[0]["to"] = unstaged,
): Promise<Mark[]> {
  const files = paths.map((path) => ({ path, version: null }));
  const { marks } = await markAs({ directory, to, files });

  return marks;
}

// Where the files are as they were marked.
async function markedNow(
  directory: string,
  marks: Mark[],
): Promise<Awaited<ReturnType<typeof readMarked>>["marked"]> {
  const { marked } = await readMarked({ directory, marks });

  return marked;
}

function head(repository: string) {
  return { commit: runGit(repository, ["rev-parse", "HEAD"]).trim() };
}

// The path alone, if the two versions are the same, or else nothing.
function ifSame(path: string, version: Buffer | undefined, as: Buffer | undefined): string[] {
  return version?.toString("latin1") === as?.toString("latin1") ? [path] : [];
}

test(
  "a file marked in a diff is marked wherever it's as that diff has it, in the worktree, the index or HEAD, and nowhere else",
  async () => {
    const tree = fc.constantFrom<keyof FileVersions>("head", "index", "worktree");

    await fc.assert(
      fc.asyncProperty(file, tree, diffAlgorithm, async ({ path, versions }, shown, algorithm) => {
        await inRepository(async (repository) => {
          setUp(repository, [{ path, versions }], algorithm);

          const to = { head: head(repository), index: staged, worktree: unstaged }[shown];
          const marks = await marksOf(repository, [path], to);
          const marked = await markedNow(repository, marks);

          expect(marked).toStrictEqual({
            worktree: ifSame(path, versions.worktree, versions[shown]),
            index: ifSame(path, versions.index, versions[shown]),
            head: ifSame(path, versions.head, versions[shown]),
          });
        });
      }),
    );
  },
  timeout,
);

test("a file marked stays so as it's staged, committed and amended, until it changes, and again once it's put back", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    writeFile(repository, "a", "marked\n");

    const marks = await marksOf(repository, ["a"]);

    runGit(repository, ["add", "a"]);

    const inIndex = await markedNow(repository, marks);

    commitAll(repository);
    runGit(repository, ["commit", "--quiet", "--amend", "--message", "Amended"]);

    const inHead = await markedNow(repository, marks);

    writeFile(repository, "a", "changed\n");

    const changed = await markedNow(repository, marks);

    writeFile(repository, "a", "marked\n");

    expect([inIndex, inHead, changed]).toStrictEqual([
      { worktree: ["a"], index: ["a"], head: [] },
      { worktree: ["a"], index: ["a"], head: ["a"] },
      { worktree: [], index: ["a"], head: ["a"] },
    ]);
    await expect(markedNow(repository, marks)).resolves.toStrictEqual(inHead);
  });
});

test("a file marked is no longer as it was marked once its mode has changed, a symlink or a directory has taken its place, or it's gone", async () => {
  await inRepository(async (repository) => {
    const paths = ["directory", "gone", "mode", "same", "symlink"];

    for (const path of paths) {
      writeFile(repository, path, "to");
    }

    const marks = await marksOf(repository, paths);

    makeExecutable(repository, "mode");
    deleteFile(repository, "gone");
    deleteFile(repository, "symlink");
    writeSymlink(repository, "symlink", "to");
    deleteFile(repository, "directory");
    writeFile(repository, "directory/file", "to");

    await expect(markedNow(repository, marks)).resolves.toMatchObject({ worktree: ["same"] });
  });
});

test("a deleted file marked stays so until there's a file again", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    deleteFile(repository, "a");

    const marks = await marksOf(repository, ["a"]);
    const deleted = await markedNow(repository, marks);

    writeFile(repository, "a", "a\n");

    expect(deleted).toStrictEqual({ worktree: ["a"], index: [], head: [] });
    await expect(markedNow(repository, marks)).resolves.toMatchObject({ worktree: [] });
  });
});

test("a submodule marked stays so until it's at another commit", async () => {
  await withSubmodule(async (repository) => {
    const kept = await keep(repository);
    const files = [{ path: "sub", version: null }];
    const { marks } = await markAs({ directory: repository, kept, to: unstaged, files });
    const same = await markedNow(repository, marks);

    writeFile(join(repository, "sub"), "d/s", "changed\n");
    commitAll(join(repository, "sub"));

    expect(same).toStrictEqual({ worktree: ["sub"], index: ["sub"], head: ["sub"] });
    await expect(markedNow(repository, marks)).resolves.toStrictEqual({
      worktree: [],
      index: ["sub"],
      head: ["sub"],
    });
  });
});

test("nothing a repository without commits has is in HEAD, so a deleted file marked is as HEAD has it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    runGit(repository, ["add", "a"]);
    deleteFile(repository, "a");

    const [gone, there] = [
      await marksOf(repository, ["a"]),
      await marksOf(repository, ["a"], staged),
    ];

    await expect(markedNow(repository, gone)).resolves.toStrictEqual({
      worktree: ["a"],
      index: [],
      head: ["a"],
    });
    await expect(markedNow(repository, there)).resolves.toStrictEqual({
      worktree: [],
      index: ["a"],
      head: [],
    });
  });
});

test("a file is marked by its mode and what git calls its contents, and one that isn't there as none", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    writeFile(repository, "gone", "a\n");
    commitAll(repository);
    makeExecutable(repository, "a");
    deleteFile(repository, "gone");

    const blob = runGit(repository, ["rev-parse", "HEAD:a"]).trim();

    await expect(marksOf(repository, ["a", "gone"])).resolves.toStrictEqual([
      { path: "a", version: `100755 ${blob}` },
      { path: "gone", version: "none" },
    ]);
  });
});

test("a file marked as several versions is marked while it's as any of them, once", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "one\n");

    const one = await marksOf(repository, ["a"]);

    writeFile(repository, "a", "two\n");

    const marks = [...one, ...(await marksOf(repository, ["a"])), ...one];

    writeFile(repository, "a", "one\n");

    await expect(markedNow(repository, marks)).resolves.toMatchObject({ worktree: ["a"] });
  });
});

test("the worktree isn't read while no file's marked, and none was reviewed", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    await expect(readMarked({ directory: repository, marks: [] })).resolves.toStrictEqual({
      since: null,
      marked: { worktree: [], index: [], head: [] },
    });
    expect(readdirSync(join(repository, ".git"))).not.toContain("better-diff");
  });
});

// The version of the file's diff on the side, as a view has read it.
async function versionShown(
  directory: string,
  path: string,
  { side, hideWhitespace }: { side: "unstaged" | "staged"; hideWhitespace: boolean },
): Promise<string> {
  const { version } = await readDiff({ directory, path, side, hideWhitespace });

  return version;
}

test.each([
  { ...unstaged, changed: ["a"], made: ["b", "c"] },
  { ...unstaged, hideWhitespace: true, changed: ["a"], made: ["b", "c"] },
  { ...staged, changed: [], made: ["a", "b", "c"] },
])(
  "a file isn't marked once its diff has changed since it was shown, though the others are: %o",
  async ({ changed, made, ...to }) => {
    await inRepository(async (repository) => {
      const directory = repository;

      for (const path of ["a", "b", "c"]) {
        writeFile(repository, path, `${path}\n`);
      }

      commitAll(repository);

      for (const path of ["a", "b", "c"]) {
        writeFile(repository, path, `${path} staged\n`);
        runGit(repository, ["add", path]);
        writeFile(repository, path, `${path} shown\n`);
      }

      const files = [
        { path: "a", version: await versionShown(directory, "a", to) },
        { path: "b", version: await versionShown(directory, "b", to) },
        { path: "c", version: null },
      ];

      writeFile(repository, "a", "a changed\n");
      writeFile(repository, "c", "c changed\n");

      const { marks, stale } = await markAs({ directory, to, files });

      expect(stale).toStrictEqual(changed);
      expect(marks.map(({ path }) => path)).toStrictEqual(made);
    });
  },
);

test("files whose diffs are as they were shown are marked, untracked ones and others together", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "a", "a\n");
    commitAll(repository);
    writeFile(repository, "a", "changed\n");
    writeFile(repository, "new", "new\n");

    const files = [
      { path: "a", version: await versionShown(directory, "a", unstaged) },
      { path: "new", version: await versionShown(directory, "new", unstaged) },
    ];

    await expect(markAs({ directory, to: unstaged, files })).resolves.toMatchObject({
      marks: [{ path: "a" }, { path: "new" }],
      stale: [],
    });
  });
});

test("a file marked in a committed diff is marked as the commit has it, whatever version is shown", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const files = [{ path: "a", version: "shown" }];
    const to = head(repository);

    writeFile(repository, "a", "changed\n");

    const { marks, stale } = await markAs({ directory: repository, to, files });

    expect(stale).toStrictEqual([]);
    await expect(markedNow(repository, marks)).resolves.toStrictEqual({
      worktree: [],
      index: ["a"],
      head: ["a"],
    });
  });
});
