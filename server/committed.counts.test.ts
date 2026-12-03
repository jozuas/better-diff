import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedCountsRpc } from "../shared/comparison";
import { commit } from "../test/commits";
import { plainFile, readFileDiff } from "../test/committed";
import { canCoexist, filePath } from "../test/file-names";
import { deleteFile, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { countCommitted } from "./committed";

async function count(
  directory: string,
  from: string | null,
  to: string,
): ReturnType<typeof countCommitted> {
  const counted = await countCommitted(committedCountsRpc.input.parse({ directory, from, to }));

  return committedCountsRpc.output.parse(counted);
}

// A line's text, with what diffs break on.
const text = fc.string({
  unit: fc.constantFrom("a", "B", " ", "\t", "\r", "é", "中", "😀"),
  maxLength: 6,
});

// A file's change: one modified, which no longer has so many of its lines from its start, and has
// the lines added after the rest, one added with its lines, or one deleted with its lines.
const change = fc.record({
  path: filePath,
  kind: fc.constantFrom("modified", "added", "deleted"),
  lines: fc.array(text, { minLength: 1, maxLength: 4 }),
  removed: fc.nat({ max: 5 }),
  added: fc.array(text, { maxLength: 4 }),
});

type Change = typeof change extends fc.Arbitrary<infer Changed> ? Changed : never;

const changes = fc
  .uniqueArray(change, { maxLength: 4, selector: ({ path }) => path })
  .filter((listed) => canCoexist(listed.map(({ path }) => path)));

// The file's lines, each told apart from every other file's, and from those it had before, so that
// git pairs no file deleted with one added as a rename, and finds no line moved.
function numbered(texts: readonly string[], file: number, version: string): string[] {
  return texts.map((line, index) => `${version} ${file} ${index} ${line}\n`);
}

interface Model {
  path: string;
  // What the file has before the change and after it, where it has it.
  before: string | undefined;
  after: string | undefined;
  // How many lines its diff adds and removes.
  adds: number;
  removes: number;
}

function modelOf({ path, kind, lines, removed, added }: Change, file: number): Model {
  const old = numbered(lines, file, "old");

  if (kind === "added") {
    const after = numbered(lines, file, "new").join("");

    return { path, before: undefined, after, adds: lines.length, removes: 0 };
  }

  if (kind === "deleted") {
    return { path, before: old.join(""), after: undefined, adds: 0, removes: lines.length };
  }

  const gone = Math.min(removed, lines.length);
  const after = [...old.slice(gone), ...numbered(added, file, "new")].join("");

  return { path, before: old.join(""), after, adds: added.length, removes: gone };
}

// Has each file as the model has it before the change, or after it, and commits them all.
function commitAs(
  repository: string,
  models: readonly Model[],
  version: "before" | "after",
): string {
  for (const model of models) {
    const content = model[version];

    if (content === undefined) {
      deleteFile(repository, model.path);
    } else {
      writeFile(repository, model.path, content);
    }
  }

  return commit(repository);
}

function sumOf(numbers: readonly number[]): number {
  let sum = 0;

  for (const number of numbers) {
    sum += number;
  }

  return sum;
}

test(
  "counts the files that differ between two commits, and the lines their diffs add and remove",
  async () => {
    await fc.assert(
      fc.asyncProperty(changes, async (listed) => {
        await inRepository(async (repository) => {
          const models = listed.map(modelOf);
          const from = commitAs(repository, models, "before");
          const to = commitAs(repository, models, "after");
          const differ = models.filter(({ before, after }) => before !== after);

          await expect(count(repository, from, to)).resolves.toStrictEqual({
            files: differ.length,
            added: sumOf(differ.map(({ adds }) => adds)),
            removed: sumOf(differ.map(({ removes }) => removes)),
          });
        });
      }),
      {
        numRuns: 30,
        // A file named with a tab alone, whose counts' field ends in tabs, as a renamed file's
        // does, ahead of another file.
        examples: [
          [
            [
              { path: "\t", kind: "modified", lines: ["a"], removed: 1, added: ["b"] },
              { path: "z", kind: "modified", lines: ["a"], removed: 0, added: ["b"] },
            ],
          ],
        ],
      },
    );
  },
  timeout,
);

test("counts a binary file that changed, without lines", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "image", "\0\u0001\u0002");

    const from = commit(repository);

    writeFile(repository, "image", "\0\u0001\u0003");
    writeFile(repository, "text", "a\n");

    const to = commit(repository);

    await expect(count(repository, from, to)).resolves.toStrictEqual({
      files: 2,
      added: 1,
      removed: 0,
    });
  });
});

test("counts a renamed file once, with the lines its diff adds and removes, though its paths have tabs", async () => {
  await inRepository(async (repository) => {
    const lines = Array.from({ length: 12 }, (_, index) => `line ${index}\n`);

    writeFile(repository, "old\tname", lines.join(""));
    writeFile(repository, "z", "z\n");

    const from = commit(repository);

    runGit(repository, ["mv", "old\tname", "new\tname\there"]);
    writeFile(repository, "new\tname\there", lines.with(3, "changed\n").join(""));
    writeFile(repository, "z", "changed z\n");

    const to = commit(repository);

    await expect(count(repository, from, to)).resolves.toStrictEqual({
      files: 2,
      added: 2,
      removed: 2,
    });
  });
});

test("counts every line of a commit without a parent as added, from no commit", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "1\n2\n");
    writeFile(repository, "b", "1\n2\n3\n");

    const root = commit(repository);

    await expect(count(repository, null, root)).resolves.toStrictEqual({
      files: 2,
      added: 5,
      removed: 0,
    });
  });
});

// A file's functions, by their names, each with a header and a line of its own, and lines that
// recur in every function, such as its closing brace: as functions move past each other, git's
// diff algorithms differ over which lines the change keeps.
const functions = fc.uniqueArray(fc.constantFrom("a", "b", "c", "é"), { maxLength: 4 });

function functionsFile(names: readonly string[]): string {
  return names.map((name) => `int ${name}() {\n\treturn "${name}";\r\n}\n\n`).join("");
}

test(
  "counts the lines a commit adds and removes as its file's diff does, whatever diff.algorithm says",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        filePath,
        fc
          .tuple(functions, functions)
          .filter(([before, after]) => before.join(",") !== after.join(",")),
        fc.constantFrom("myers", "minimal", "patience", "histogram"),
        async (path, [before, after], algorithm) => {
          await inRepository(async (repository) => {
            writeFile(repository, path, functionsFile(before));

            const from = commit(repository);

            writeFile(repository, path, functionsFile(after));

            const to = commit(repository);

            runGit(repository, ["config", "diff.algorithm", algorithm]);

            const { added, removed } = await readFileDiff({
              directory: repository,
              from,
              to,
              file: plainFile(path),
            });

            await expect(count(repository, from, to)).resolves.toStrictEqual({
              files: 1,
              added,
              removed,
            });
          });
        },
      ),
      {
        numRuns: 30,
        // A function moved past another, which patience diffs as more lines changed than myers.
        examples: [
          [
            "f.c",
            [
              ["a", "b"],
              ["b", "a", "c"],
            ],
            "patience",
          ],
        ],
      },
    );
  },
  timeout,
);
