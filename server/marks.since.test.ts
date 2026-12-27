import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Mark } from "../shared/review";
import { bothPaths, listFiles, plainFile, readFileDiff } from "../test/committed";
import { fileVersions } from "../test/file-contents";
import { canCoexist, filePath } from "../test/file-names";
import {
  commitAll,
  deleteFile,
  inRepository,
  makeExecutable,
  runGit,
  timeout,
  writeFile,
} from "../test/repository";
import { gitDirectory, keep, markAs, readMarked, reviewedDirectory } from "../test/snapshots";
import { writeVersion } from "../test/staging";
import { git } from "./git";
import { storesFrom } from "./snapshots";

const unstaged = { side: "unstaged", hideWhitespace: false } as const;

async function markNow(directory: string, kept: string, paths: readonly string[]): Promise<Mark[]> {
  const files = paths.map((path) => ({ path, version: null }));
  const { marks } = await markAs({ directory, kept, to: unstaged, files });

  return marks;
}

// What the changes since the worktree was kept as the tree go between.
async function sinceOf(
  directory: string,
  kept: string,
  marks: Mark[],
): Promise<{ from: string; now: string }> {
  const { since } = await readMarked({ directory, kept, marks });

  return { from: since?.from ?? "", now: since?.now ?? "" };
}

// The file as the tree that what's changed since goes from has it, or undefined where it has none.
async function contentFrom(
  directory: string,
  tree: string,
  path: string,
): Promise<string | undefined> {
  const alternates = await storesFrom(directory, tree);

  const [content] = await Promise.allSettled([
    git(directory, "cat-file", ["blob", `${tree}:${path}`], [], { alternates }),
  ]);

  return content.status === "fulfilled" ? content.value.toString("latin1") : undefined;
}

type Version = "reviewed" | "first" | "second" | "now";

// A file as reviewed, as it was each of two times it could be marked since, with which of them it
// was, and as it is now.
const file = fc
  .record({
    path: filePath,
    versions: fileVersions,
    since: fileVersions,
    markedFirst: fc.boolean(),
    markedSecond: fc.boolean(),
  })
  .map(({ path, versions, since, markedFirst, markedSecond }) => ({
    path,
    markedFirst,
    markedSecond,
    versions: {
      reviewed: versions.head,
      first: versions.index,
      second: versions.worktree,
      now: since.worktree,
    },
  }));

type File = typeof file extends fc.Arbitrary<infer T> ? T : never;

const files = fc
  .uniqueArray(file, { minLength: 1, maxLength: 3, selector: ({ path }) => path })
  .filter((listed) => canCoexist(listed.map(({ path }) => path)));

function write(repository: string, listed: readonly File[], version: Version): void {
  for (const { path, versions } of listed) {
    writeVersion(repository, path, versions[version]);
  }
}

async function contentsFrom(
  repository: string,
  kept: string,
  marks: Mark[],
  listed: readonly File[],
): Promise<(string | undefined)[]> {
  const { from } = await sinceOf(repository, kept, marks);

  const contents = await Promise.all(
    listed.map(async ({ path }) => {
      const content = await contentFrom(repository, from, path);

      return content;
    }),
  );

  return contents;
}

function textOf({ versions }: File, version: Version): string | undefined {
  return versions[version]?.toString("latin1");
}

// Whether the file is now as it's been since the review.
function isBack(listed: File): boolean {
  return (["reviewed", "first", "second"] as const).some(
    (version) => textOf(listed, version) === textOf(listed, "now"),
  );
}

// How the file was marked last, or if it wasn't, as it was reviewed.
function lastSeen({ markedFirst, markedSecond }: File): Version {
  if (markedSecond) {
    return "second";
  }

  return markedFirst ? "first" : "reviewed";
}

test(
  "what's changed since the review goes from each file as it was marked last since, or else as it was reviewed, and still does once they're marked as they are",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        files.filter((listed) => !listed.some(isBack)),
        async (listed) => {
          await inRepository(async (repository) => {
            write(repository, listed, "reviewed");

            const kept = await keep(repository);

            write(repository, listed, "first");

            const first = await markNow(
              repository,
              kept,
              listed.filter(({ markedFirst }) => markedFirst).map(({ path }) => path),
            );

            write(repository, listed, "second");

            const second = await markNow(
              repository,
              kept,
              listed.filter(({ markedSecond }) => markedSecond).map(({ path }) => path),
            );

            write(repository, listed, "now");

            const marks = [...first, ...second];
            const from = await contentsFrom(repository, kept, marks, listed);

            const now = await markNow(
              repository,
              kept,
              listed.map(({ path }) => path),
            );

            expect(from).toStrictEqual(listed.map((each) => textOf(each, lastSeen(each))));
            await expect(
              contentsFrom(repository, kept, [...marks, ...now], listed),
            ).resolves.toStrictEqual(from);
          });
        },
      ),
      { numRuns: 60 },
    );
  },
  timeout,
);

test("nothing's changed since the review in a file put back as it was reviewed, though it was marked as something else since", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "reviewed\n");

    const kept = await keep(repository);

    writeFile(repository, "a", "marked\n");

    const marks = await markNow(repository, kept, ["a"]);

    writeFile(repository, "a", "reviewed\n");

    await expect(sinceOf(repository, kept, marks)).resolves.toStrictEqual({
      from: kept,
      now: kept,
    });
  });
});

test("reads the diff of a file changed since it was marked from how it was marked, and lists the others as they've changed since the review", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    for (const path of ["marked", "marked and as it was", "not marked", "unchanged"]) {
      writeFile(repository, path, "reviewed\n");
    }

    commitAll(repository);

    const kept = await keep(repository);

    writeFile(repository, "marked", "reviewed\nmarked\n");
    writeFile(repository, "marked and as it was", "marked\n");
    writeFile(repository, "not marked", "changed\n");

    const marks = await markNow(repository, kept, ["marked", "marked and as it was"]);

    writeFile(repository, "marked", "reviewed\nmarked\nsince\n");

    const { from, now } = await sinceOf(repository, kept, marks);
    const listed = await listFiles(directory, from, now);
    const diff = await readFileDiff({ directory, from, to: now, file: plainFile("marked") });

    expect(bothPaths(listed)).toStrictEqual(["marked", "marked and as it was", "not marked"]);
    expect(
      diff.hunks.flatMap(({ lines }) => lines.map(({ kind, text }) => [kind, text])),
    ).toStrictEqual([
      ["context", "reviewed"],
      ["context", "marked"],
      ["added", "since"],
    ]);
  });
});

test("what's changed goes from the worktree reviewed while no file has changed since it was marked", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const kept = await keep(repository);

    writeFile(repository, "a", "marked\n");

    const marks = await markNow(repository, kept, ["a"]);

    await expect(sinceOf(repository, kept, marks)).resolves.toMatchObject({ from: kept });
  });
});

test("files marked before the last review, or since another, were reviewed again by it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "marked\n");
    runGit(repository, ["add", "a"]);

    const earlier = await keep(repository);

    const before = await markAs({
      directory: repository,
      to: unstaged,
      files: [{ path: "a", version: null }],
    });

    const since = await markNow(repository, earlier, ["a"]);

    writeFile(repository, "a", "reviewed\n");

    const kept = await keep(repository);

    writeFile(repository, "a", "since\n");

    expect(before.marks[0]).not.toHaveProperty("kept");
    await expect(sinceOf(repository, kept, [...before.marks, ...since])).resolves.toMatchObject({
      from: kept,
    });
  });
});

test("a file marked since a review whose worktree is no longer kept is marked all the same, and nothing's changed since it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const marks = await markNow(repository, "0123456789", ["a"]);

    expect(marks[0]).not.toHaveProperty("kept");
    await expect(
      readMarked({ directory: repository, kept: "0123456789", marks }),
    ).resolves.toStrictEqual({ since: null, marked: { worktree: ["a"], index: [], head: [] } });
  });
});

test("what's changed still goes from a file as it was marked once git has collected the repository's garbage", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeFile(repository, "a", "marked\n");
    runGit(repository, ["add", "a"]);

    const marks = await markNow(repository, kept, ["a"]);

    writeFile(repository, "a", "since\n");
    runGit(repository, ["add", "a"]);
    runGit(repository, ["gc", "--quiet", "--prune=now"]);

    const { from } = await sinceOf(repository, kept, marks);

    await expect(contentFrom(repository, from, "a")).resolves.toBe("marked\n");
  });
});

test("what's changed goes from the worktree reviewed where how a file was marked is gone", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const kept = await keep(repository);
    const gone = { path: "a", version: `100644 ${"1".repeat(40)}`, kept };

    writeFile(repository, "a", "since\n");

    await expect(sinceOf(repository, kept, [gone])).resolves.toMatchObject({ from: kept });
  });
});

test("what's changed goes from a file marked as deleted, as executable, and in place of a directory", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "deleted", "one\ntwo\nthree\n");
    writeFile(repository, "mode", "a\n");
    writeFile(repository, "was a directory/file", "a\n");

    const kept = await keep(repository);

    deleteFile(repository, "deleted");
    makeExecutable(repository, "mode");
    runGit(repository, ["clean", "--quiet", "--force", "-d", "was a directory"]);
    writeFile(repository, "was a directory", "marked\n");

    const marks = await markNow(repository, kept, ["deleted", "mode", "was a directory"]);

    writeFile(repository, "deleted", "back\n");
    writeFile(repository, "mode", "changed\n");
    writeFile(repository, "was a directory", "changed\n");

    const { from } = await sinceOf(repository, kept, marks);

    const alternates = await storesFrom(repository, from);
    const args = ["-r", "--format=%(objectmode) %(path)", from];
    const listed = await git(repository, "ls-tree", args, [], { alternates });

    expect(listed.toString().split("\0")).toStrictEqual([
      "100755 mode",
      "100644 was a directory",
      "",
    ]);
  });
});

test("reading what's changed since a review keeps nothing more while no file's been marked since", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const before = await markNow(repository, "0123456789", ["a"]);
    const kept = await keep(repository);
    const directory = reviewedDirectory(repository);

    writeFile(repository, "a", "since\n");

    await expect(sinceOf(repository, kept, before)).resolves.toMatchObject({ from: kept });
    expect(reviewedDirectory(repository)).toStrictEqual(directory);
  });
});

test("marking a file, and reading what's changed since, leave the repository's index, objects and refs as they are", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const before = gitDirectory(repository);
    const kept = await keep(repository);

    writeFile(repository, "a", "marked\n");

    const marks = await markNow(repository, kept, ["a"]);

    writeFile(repository, "a", "since\n");
    await sinceOf(repository, kept, marks);

    expect(gitDirectory(repository)).toStrictEqual(before);
  });
});
