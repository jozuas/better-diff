import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { LineMap } from "../shared/diff";
import { forward } from "../shared/versions";
import { commit } from "../test/commits";
import { numberingOf } from "../test/committed";
import { filePath } from "../test/file-names";
import { deleteFile, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { keep } from "../test/snapshots";
import { diffAlgorithm } from "../test/staging";

// Which of the merge base, the worktree reviewed and HEAD, committed since that was, have a line.
// Most lines are in each, so that diffs between them have unchanged lines between their changes.
const presence = fc.oneof(
  { weight: 3, arbitrary: fc.constant({ base: true, reviewed: true, head: true }) },
  {
    weight: 2,
    arbitrary: fc.record({ base: fc.boolean(), reviewed: fc.boolean(), head: fc.boolean() }),
  },
);

const presences = fc.array(presence, { maxLength: 16 });

// The lines a version has, each with text no other has.
function linesIn(
  version: "base" | "reviewed" | "head",
  lines: readonly { base: boolean; reviewed: boolean; head: boolean }[],
): string[] {
  return lines.flatMap((has, at) => (has[version] ? [`line ${at}\té\n`] : []));
}

// The number each of the lines has among the others, if it's one of them.
function numbersIn(others: readonly string[], lines: readonly string[]): (number | undefined)[] {
  return lines.map((line) => (others.includes(line) ? others.indexOf(line) + 1 : undefined));
}

// The number each of as many lines, from the first, has in the version the diff goes to.
function numbersBy(count: number, map: LineMap = []): (number | undefined)[] {
  return Array.from({ length: count }, (_, at) => forward(map, at + 1));
}

const asked = { hideWhitespace: false, commentable: true };

test(
  "a line of the worktree reviewed is numbered in HEAD and in the merge base as the line each has it as, and in neither where it doesn't have it",
  async () => {
    await fc.assert(
      fc.asyncProperty(filePath, presences, diffAlgorithm, async (path, lines, algorithm) => {
        await inRepository(async (repository) => {
          runGit(repository, ["config", "diff.algorithm", algorithm]);
          writeFile(repository, path, linesIn("base", lines).join(""));

          const base = commit(repository, "Base");
          const reviewed = linesIn("reviewed", lines);

          writeFile(repository, path, reviewed.join(""));

          const to = await keep(repository);

          writeFile(repository, path, linesIn("head", lines).join(""));
          commit(repository, "Since");

          const input = { directory: repository, to, paths: [path], base, ...asked };
          const [[, numbered] = [path, { path }]] = await numberingOf(input);
          const { toHead, toBase } = numbered;

          expect(toBase?.commit).toBe(base);
          expect(numbersBy(reviewed.length, toHead)).toStrictEqual(
            numbersIn(linesIn("head", lines), reviewed),
          );
          expect(numbersBy(reviewed.length, toBase?.lines)).toStrictEqual(
            numbersIn(linesIn("base", lines), reviewed),
          );
        });
      }),
      { numRuns: 40 },
    );
  },
  timeout,
);

const four = "one\ntwo\nthree\nfour\n";

test("a file reviewed is numbered in the merge base as the file the branch has renamed since it left that, before the review or after it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "before.txt", four);
    writeFile(repository, "after.txt", `${four}five\n`);

    const base = commit(repository, "Base");

    deleteFile(repository, "before.txt");
    writeFile(repository, "moved before.txt", `zero\n${four}`);
    commit(repository, "Rename one");

    const to = await keep(repository);

    deleteFile(repository, "after.txt");
    writeFile(repository, "moved after.txt", `${four}FIVE\n`);
    commit(repository, "Rename the other");

    const paths = ["moved before.txt", "after.txt"];
    const numbered = await numberingOf({ directory: repository, to, paths, base, ...asked });

    expect(
      numbered.map(([path, review]) => [path, review.path, numbersBy(5, review.toBase?.lines)]),
    ).toStrictEqual([
      ["moved before.txt", "moved before.txt", [undefined, 1, 2, 3, 4]],
      ["after.txt", "moved after.txt", [1, 2, 3, 4, 5]],
    ]);
  });
});

test("a file reviewed isn't numbered in the merge base where that has it as a binary file, nor where the branch has it from another file there than it was reviewed as", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", Buffer.from([0x00, 0x0a]));
    writeFile(repository, "b.txt", four);
    writeFile(repository, "c.txt", "five\nsix\nseven\neight\n");

    const base = commit(repository, "Base");

    writeFile(repository, "a.txt", "one\n");
    commit(repository, "Change");
    deleteFile(repository, "b.txt");
    writeFile(repository, "moved.txt", four);

    const to = await keep(repository);

    writeFile(repository, "b.txt", four);
    deleteFile(repository, "c.txt");
    writeFile(repository, "moved.txt", "five\nsix\nseven\neight\n");
    commit(repository, "Move c rather than b");

    const paths = ["a.txt", "c.txt", "moved.txt"];
    const numbered = await numberingOf({ directory: repository, to, paths, base, ...asked });

    expect(numbered.map(([path, { toBase }]) => [path, toBase?.commit])).toStrictEqual([
      ["a.txt", undefined],
      ["c.txt", base],
      ["moved.txt", undefined],
    ]);
  });
});

test("a file isn't numbered in a merge base that isn't given", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", four);
    commit(repository, "Base");

    const to = await keep(repository);
    const numbered = await numberingOf({ directory: repository, to, paths: ["a.txt"], ...asked });

    expect(numbered).toStrictEqual([["a.txt", { path: "a.txt", staged: [], unstaged: [] }]]);
  });
});
