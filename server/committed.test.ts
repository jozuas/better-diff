import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedDiffsRpc, mostCommittedFiles } from "../shared/comparison";
import { commit, hashOf } from "../test/commits";
import { fileAt, listFiles, plainFile, readFileDiff, readFileDiffs } from "../test/committed";
import { canCoexist } from "../test/file-names";
import { deleteFile, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { diffAlgorithm, file, setUp } from "../test/staging";
import { listChanges } from "./changes";
import { readDiff } from "./diff";

const files = fc
  .uniqueArray(file, { minLength: 1, maxLength: 4, selector: ({ path }) => path })
  .filter((listed) => canCoexist(listed.map(({ path }) => path)));

test(
  "reads a committed file's diff as STAGED read it before it was committed",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        files,
        diffAlgorithm,
        fc.boolean(),
        fc.boolean(),
        async (listed, algorithm, hideWhitespace, entire) => {
          await inRepository(async (repository) => {
            const directory = repository;

            setUp(repository, listed, algorithm);

            const from = hashOf(repository, "HEAD");
            const { staged: paths } = await listChanges({ directory });

            const staged = await Promise.all(
              paths.map(async (path) => {
                const { review: _, ...diff } = await readDiff({
                  directory,
                  path,
                  side: "staged",
                  entire,
                  hideWhitespace,
                });

                return diff;
              }),
            );

            // Only what's staged, without the worktree's changes.
            runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Commit"]);

            const to = hashOf(repository, "HEAD");
            const found = await listFiles(repository, from, to);

            const committed = await Promise.all(
              paths.map(async (path) => {
                const diff = await readFileDiff({
                  directory,
                  from,
                  to,
                  file: fileAt(found, path),
                  entire,
                  hideWhitespace,
                });

                return diff;
              }),
            );

            expect(committed).toStrictEqual(staged);
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);

test(
  "reads several committed files' diffs as each one's own, in the order they're asked for",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        files,
        diffAlgorithm,
        fc.boolean(),
        async (listed, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            const directory = repository;

            setUp(repository, listed, algorithm);

            const from = hashOf(repository, "HEAD");
            const to = commit(repository);
            const found = await listFiles(repository, from, to);

            const each = await Promise.all(
              found.map(async (committedFile) => {
                const diff = await readFileDiff({
                  directory,
                  from,
                  to,
                  file: committedFile,
                  hideWhitespace,
                });

                return { ...diff, path: committedFile.path };
              }),
            );

            await expect(
              readFileDiffs({ directory, from, to, files: found, hideWhitespace }),
            ).resolves.toStrictEqual({ files: each });
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);

test("reads a renamed file's diff from the path it was renamed from", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "old.ts", "const a = 1;\nconst b = 2;\nconst c = 3;\n");

    const from = commit(repository);

    runGit(repository, ["mv", "old.ts", "new.ts"]);
    writeFile(repository, "new.ts", "const a = 1;\nconst b = 2;\nconst d = 4;\n");

    const to = commit(repository);
    const renamed = { path: "new.ts", renamedFrom: "old.ts", submodule: false };
    const diff = await readFileDiff({ directory, from, to, file: renamed });

    expect(diff).toMatchObject({ kind: "text", renamedFrom: "old.ts", added: 1, removed: 1 });
    await expect(readFileDiffs({ directory, from, to, files: [renamed] })).resolves.toStrictEqual({
      files: [{ ...diff, path: "new.ts" }],
    });
  });
});

test("reads a file listed as renamed that git no longer pairs as a new one", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "old", "a\nb\nc\n");

    const from = commit(repository);

    deleteFile(repository, "old");
    writeFile(repository, "new", "x\ny\nz\n");

    const to = commit(repository);
    const listed = { path: "new", renamedFrom: "old", submodule: false };
    const diff = await readFileDiff({ directory, from, to, file: listed });

    expect(diff).toMatchObject({ kind: "text", added: 3, removed: 0 });
    expect(diff.renamedFrom).toBeUndefined();
    await expect(readFileDiffs({ directory, from, to, files: [listed] })).resolves.toStrictEqual({
      files: [{ ...diff, path: "new" }],
    });
  });
});

test("hides a renamed file's whitespace changes where they're to be hidden", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "old", "a\nb\nc\nd\n");

    const from = commit(repository);

    runGit(repository, ["mv", "old", "new"]);
    writeFile(repository, "new", "a\n b\nc\nd\n");

    const to = commit(repository);
    const renamed = { path: "new", renamedFrom: "old", submodule: false };

    await expect(readFileDiff({ directory, from, to, file: renamed })).resolves.toMatchObject({
      kind: "text",
      renamedFrom: "old",
      added: 1,
      removed: 1,
    });
    await expect(
      readFileDiff({ directory, from, to, file: renamed, hideWhitespace: true }),
    ).resolves.toMatchObject({ kind: "whitespace", renamedFrom: "old", added: 0, removed: 0 });
  });
});

test("reads every line of a commit's new file, from no commit", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "d/b", "b\n");

    const to = commit(repository);

    const diff = await readFileDiff({
      directory: repository,
      from: null,
      to,
      file: plainFile("d/b"),
    });

    expect(diff.hunks).toStrictEqual([
      {
        oldStart: 0,
        newStart: 1,
        lines: [{ kind: "added", text: "b", newline: true, runs: [] }],
      },
    ]);
  });
});

test("sends every line of the new version only where it's asked for", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "a", "a\nb\n");

    const from = commit(repository);

    writeFile(repository, "a", "a\nc\n");

    const to = commit(repository);
    const hunks = await readFileDiff({ directory, from, to, file: plainFile("a") });
    const entire = await readFileDiff({ directory, from, to, file: plainFile("a"), entire: true });

    expect(hunks).toMatchObject({ contents: [], newLines: 2 });
    expect(entire.contents.map(({ text }) => text)).toStrictEqual(["a", "c"]);
  });
});

test("says why a file's diff can't be read, in its place among the others'", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const from = commit(repository);
    const gone = "0".repeat(from.length);

    const { files: read } = await readFileDiffs({
      directory: repository,
      from,
      to: gone,
      files: [plainFile("a")],
    });

    expect(read).toHaveLength(1);
    expect(read[0]).toHaveProperty("path", "a");
    expect(read[0]).toHaveProperty("error", expect.stringContaining("git diff failed"));
  });
});

test("reads as many committed files as one view reads, more than one diff of several takes", async () => {
  await inRepository(async (repository) => {
    const paths = Array.from({ length: mostCommittedFiles }, (_, index) => `file ${index}`);
    const from = commit(repository);

    for (const path of paths) {
      writeFile(repository, path, `${path}\n`);
    }

    const to = commit(repository);
    const found = await listFiles(repository, from, to);
    const group = await readFileDiffs({ directory: repository, from, to, files: found });

    expect(group.files.map(({ path }) => path)).toStrictEqual(paths.toSorted());
    expect(group.files).toMatchObject(paths.map(() => ({ added: 1, removed: 0 })));
  });
});

test("takes no more committed files than one view reads", () => {
  const listed = Array.from({ length: mostCommittedFiles + 1 }, (_, index) =>
    plainFile(`${index}`),
  );

  const input = { directory: "/", from: null, to: "a", hideWhitespace: false };

  expect(committedDiffsRpc.input.safeParse({ ...input, files: listed }).success).toBe(false);
  expect(committedDiffsRpc.input.safeParse({ ...input, files: listed.slice(1) }).success).toBe(
    true,
  );
});
