import * as fc from "fast-check";
import { expect, test } from "vitest";

import { forward } from "../shared/versions";
import { commit, hashOf } from "../test/commits";
import { listFiles, plainFile, readFileDiff, readFileDiffs } from "../test/committed";
import { files } from "../test/groups";
import {
  deleteFile,
  inRepository,
  makeUnreadable,
  runGit,
  timeout,
  writeFile,
  writeSymlink,
} from "../test/repository";
import { diffAlgorithm, file, setUp } from "../test/staging";
import type { Diff } from "../test/staging";
import { nestRepository } from "../test/submodules";
import { kindsOf, readA } from "../test/uncommitted";
import { readDiff } from "./diff";

const newline = 0x0a;

// The bytes git's --ignore-all-space ignores, of those a generated line has.
const whitespace = new Set([0x20, 0x09, 0x0d]);

// The lines of a version of a file, as git splits them, each as its bytes in hex, without the
// whitespace a diff that hides whitespace changes ignores, where it does. None for a version
// without the file.
function linesOf(version: Buffer | undefined, hideWhitespace: boolean): string[] {
  const text = (version ?? Buffer.alloc(0)).toString("latin1");
  const lines = text.split(String.fromCodePoint(newline));

  return (text.endsWith("\n") ? lines.slice(0, -1) : lines)
    .filter((_, at) => text !== "" || at > 0)
    .map((line) =>
      [...Buffer.from(line, "latin1")]
        .filter((byte) => !hideWhitespace || !whitespace.has(byte))
        .join(" "),
    );
}

type Hunks = ReturnType<typeof kindsOf>;

// Each of HEAD's lines that the hunks of the file's staged diff, and then of its unstaged one,
// number in the worktree, with the worktree's line at that number.
function keptLines(
  head: readonly string[],
  worktree: readonly string[],
  staged: Hunks,
  unstaged: Hunks,
): (string | undefined)[][] {
  return head.flatMap((line, at) => {
    const inIndex = forward(staged, at + 1);
    const now = inIndex === undefined ? undefined : forward(unstaged, inIndex);

    return now === undefined ? [] : [[line, worktree[now - 1]]];
  });
}

test(
  "a committed diff that goes to the commit HEAD is at numbers HEAD's lines by the hunks of the file's uncommitted diffs, as those read them, and a line they number in the worktree is the same line there",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        file,
        diffAlgorithm,
        fc.boolean(),
        fc.boolean(),
        async ({ path, versions }, algorithm, hideWhitespace, entire) => {
          await inRepository(async (repository) => {
            setUp(repository, [{ path, versions }], algorithm);

            const asked = { directory: repository, path, hideWhitespace, expand: true };
            const staged = await readDiff({ ...asked, side: "staged" });
            const unstaged = await readDiff({ ...asked, side: "unstaged" });

            const { review } = await readFileDiff({
              directory: repository,
              from: null,
              to: hashOf(repository, "HEAD"),
              file: plainFile(path),
              hideWhitespace,
              entire,
              commentable: true,
            });

            expect(review).toStrictEqual({
              path,
              staged: kindsOf(staged.hunks),
              unstaged: kindsOf(unstaged.hunks),
            });

            const kept = keptLines(
              linesOf(versions.head, hideWhitespace),
              linesOf(versions.worktree, hideWhitespace),
              kindsOf(staged.hunks),
              kindsOf(unstaged.hunks),
            );

            expect(kept.map(([line]) => line)).toStrictEqual(kept.map(([, now]) => now));
          });
        },
      ),
      { numRuns: 50 },
    );
  },
  timeout,
);

test(
  "each file of committed diffs read together is numbered as its own diff is",
  async () => {
    await fc.assert(
      fc.asyncProperty(files, diffAlgorithm, async (written, algorithm) => {
        await inRepository(async (repository) => {
          setUp(repository, written, algorithm);

          const between = { directory: repository, from: null, to: hashOf(repository, "HEAD") };
          const listed = await listFiles(repository, between.from, between.to);
          const read = await readFileDiffs({ ...between, files: listed, commentable: true });

          const own = await Promise.all(
            listed.map(async (committed) => {
              const diff = await readFileDiff({ ...between, file: committed, commentable: true });

              return diff.review;
            }),
          );

          expect(read.files).toMatchObject(own.map((review) => ({ review })));
          expect(own).not.toContain(undefined);
        });
      }),
      { numRuns: 30 },
    );
  },
  timeout,
);

// A repository whose HEAD has `a.txt` as three lines, after a commit that had it as two, with its
// second line changed in the index, and its first in the worktree.
function partlyStaged(repository: string) {
  writeFile(repository, "a.txt", "one\ntwo\n");

  const before = commit(repository, "Start");

  writeFile(repository, "a.txt", "one\ntwo\nthree\n");

  const head = commit(repository, "Add three");

  writeFile(repository, "a.txt", "one\nTWO\nthree\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "ONE\nTWO\nthree\n");

  return { before, head };
}

test("a committed diff is numbered only where that's asked for", async () => {
  await inRepository(async (repository) => {
    const { before, head } = partlyStaged(repository);
    const asked = { directory: repository, from: before, to: head, file: plainFile("a.txt") };

    await expect(readFileDiff({ ...asked, commentable: true })).resolves.toHaveProperty(
      "review.path",
      "a.txt",
    );
    await expect(readFileDiff({ ...asked, commentable: false })).resolves.not.toHaveProperty(
      "review",
    );
    await expect(readFileDiff(asked)).resolves.not.toHaveProperty("review");

    const together = { ...asked, files: [asked.file] };
    const numbered = await readFileDiffs({ ...together, commentable: true });
    const plain = await readFileDiffs(together);

    expect(numbered.files[0]).toHaveProperty("review.path", "a.txt");
    expect(plain.files[0]).not.toHaveProperty("review");
  });
});

test("a committed diff that goes to another commit than the one HEAD is at isn't numbered, as its lines aren't HEAD's", async () => {
  await inRepository(async (repository) => {
    const { before } = partlyStaged(repository);
    const asked = { directory: repository, from: null, to: before, file: plainFile("a.txt") };
    const read = await readFileDiff({ ...asked, commentable: true });
    const together = await readFileDiffs({ ...asked, files: [asked.file], commentable: true });

    expect(read).toMatchObject({ kind: "text", added: 2 });
    expect(read).not.toHaveProperty("review");
    expect(together.files[0]).not.toHaveProperty("review");
  });
});

test("a committed file without uncommitted changes is numbered as it is, though other files have some", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");
    writeFile(repository, "b.txt", "one\n");

    const head = commit(repository, "Start");

    writeFile(repository, "b.txt", "two\n");

    const read = await readFileDiff({
      directory: repository,
      from: null,
      to: head,
      file: plainFile("a.txt"),
      commentable: true,
    });

    expect(read.review).toStrictEqual({ path: "a.txt", staged: [], unstaged: [] });
  });
});

test("a committed file whose uncommitted diffs can't be read is read without how the review numbers it, and leaves the others numbered", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");
    writeFile(repository, "b.txt", "one\n");

    const head = commit(repository, "Start");

    writeFile(repository, "a.txt", "two\n");
    writeFile(repository, "b.txt", "two\n");
    makeUnreadable(repository, "a.txt");

    const between = { directory: repository, from: null, to: head };
    const read = await readFileDiff({ ...between, file: plainFile("a.txt"), commentable: true });

    const together = await readFileDiffs({
      ...between,
      files: [plainFile("a.txt"), plainFile("b.txt")],
      commentable: true,
    });

    expect(read).toMatchObject({ kind: "text", added: 1 });
    expect(read).not.toHaveProperty("uncommitted");
    expect(together.files[0]).not.toHaveProperty("uncommitted");
    expect(together.files[1]).toHaveProperty("review.path", "b.txt");
  });
});

// NUL, which makes git take a file for binary.
const binary = Buffer.from([0x00, 0x0a]);

// The lines of the file HEAD has at the path, `a.txt` unless it's given, its second changed on
// another branch, and on HEAD's since, which merging the other branch leaves with merge conflicts.
function mergeConflicting(repository: string, path = "a.txt"): void {
  runGit(repository, ["checkout", "--quiet", "-b", "other"]);
  writeFile(repository, path, "one\nTWO\n");
  commit(repository, "Other");
  runGit(repository, ["checkout", "--quiet", "-"]);
  writeFile(repository, path, "one\n2\n");
  commit(repository, "Ours");
  expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("Command failed");
}

test("a committed file with merge conflicts at a path with spaces in it is numbered by neither of its uncommitted diffs", async () => {
  await inRepository(async (repository) => {
    const path = "a conflicted file.txt";

    writeFile(repository, path, "one\ntwo\n");
    commit(repository, "Start");
    mergeConflicting(repository, path);

    const read = await readFileDiff({
      directory: repository,
      from: null,
      to: hashOf(repository, "HEAD"),
      file: plainFile(path),
      commentable: true,
    });

    expect(read.review).toStrictEqual({ path });
  });
});

// How the review numbers lines where only one of a file's uncommitted diffs numbers them, with no
// changes, as the other has none.
const onlyStaged = { path: "a.txt", staged: [] };
const onlyUnstaged = { path: "a.txt", unstaged: [] };

test.each<[string, (repository: string) => void, NonNullable<Diff["review"]>]>([
  [
    "a binary file in the worktree, which has no lines of the worktree's",
    (repository) => {
      writeFile(repository, "a.txt", binary);
    },
    onlyStaged,
  ],
  [
    "a binary file in the index, which has no lines of HEAD's, nor of the index's",
    (repository) => {
      writeFile(repository, "a.txt", binary);
      runGit(repository, ["add", "a.txt"]);
    },
    onlyUnstaged,
  ],
  [
    "a symlink in the worktree, which has no lines of the worktree's",
    (repository) => {
      deleteFile(repository, "a.txt");
      writeSymlink(repository, "a.txt", "b.txt");
    },
    onlyStaged,
  ],
  [
    "a repository inside the worktree, which git status lists as a submodule, whose diffs on either side have no lines",
    (repository) => {
      deleteFile(repository, "a.txt");
      nestRepository(repository, "a.txt");
    },
    { path: "a.txt" },
  ],
  ["merge conflicts, which have no lines of HEAD's", mergeConflicting, { path: "a.txt" }],
])(
  "a committed file the uncommitted changes have as %s, is numbered only by the diffs that number lines",
  async (_, change, review) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a.txt", "one\ntwo\n");
      commit(repository, "Start");
      change(repository);

      const read = await readA(repository);

      expect(read).toMatchObject({ kind: "text", added: 2 });
      expect(read.review).toStrictEqual(review);
    });
  },
);
