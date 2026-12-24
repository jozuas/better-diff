import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { LineMap } from "../shared/diff";
import { forward } from "../shared/versions";
import { commit, hashOf } from "../test/commits";
import { numberingOf } from "../test/committed";
import { filePath } from "../test/file-names";
import {
  deleteFile,
  inRepository,
  makeExecutable,
  runGit,
  timeout,
  writeFile,
} from "../test/repository";
import { diffAlgorithm } from "../test/staging";

// Which of a commit and HEAD, which comes after it, have a line. Most lines are in both, so that a
// diff from the one to the other has unchanged lines between its changes.
const presence = fc.oneof(
  { weight: 3, arbitrary: fc.constant({ before: true, now: true }) },
  { weight: 1, arbitrary: fc.record({ before: fc.boolean(), now: fc.boolean() }) },
);

// A file's lines, each with text no other has, as a commit has them and as HEAD does, which can have
// one with other whitespace.
const versions = fc
  .array(
    fc.record({
      has: presence,
      ending: fc.constantFrom("", "\r", "\té", " x"),
      indented: fc.boolean(),
    }),
    { maxLength: 16 },
  )
  .map((lines) => {
    const texts = lines.map((line, at) => ({ ...line, text: `line ${at}${line.ending}` }));

    return {
      before: texts.flatMap(({ has, text }) => (has.before ? [text] : [])),
      now: texts.flatMap(({ has, indented, text }) =>
        has.now ? [indented ? `\t${text}` : text] : [],
      ),
    };
  });

// The text of the lines, whose last ends with a newline only where it's told to.
function textOf(lines: readonly string[], ended: boolean): string {
  return lines.join("\n") + (ended && lines.length > 0 ? "\n" : "");
}

// The lines git has the file at the revision as, each with the newline that ends it, and without
// whitespace where changes to it are hidden, as a diff compares them.
function linesAt(repository: string, revision: string, path: string, hidden: boolean): string[] {
  const lines = runGit(repository, ["show", `${revision}:${path}`]).match(/[^\n]*\n|[^\n]+$/gu);

  return (lines ?? []).map((line) => (hidden ? line.replaceAll(/\s/gu, "") : line));
}

// The numbers in HEAD of as many of the lines a commit has, from its first, by the diff to HEAD.
function inHead(count: number, toHead: LineMap = []): (number | undefined)[] {
  return Array.from({ length: count }, (_, at) => forward(toHead, at + 1));
}

// The number of the line among the lines, none of which are the same, if it's one of them.
function numberOf(line: string, lines: readonly string[]): number | undefined {
  return lines.includes(line) ? lines.indexOf(line) + 1 : undefined;
}

test(
  "a line of an earlier commit is numbered in HEAD as the line HEAD still has it as, and one HEAD no longer has isn't",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        filePath,
        versions,
        fc.tuple(fc.boolean(), fc.boolean()),
        diffAlgorithm,
        fc.boolean(),
        async (path, { before, now }, [endedBefore, endedNow], algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            runGit(repository, ["config", "diff.algorithm", algorithm]);
            writeFile(repository, path, textOf(before, endedBefore));

            const to = commit(repository, "Before");

            writeFile(repository, path, textOf(now, endedNow));
            commit(repository, "Since");

            const numbered = await numberingOf({
              directory: repository,
              to,
              paths: [path],
              hideWhitespace,
              commentable: true,
            });

            const had = linesAt(repository, to, path, hideWhitespace);
            const has = linesAt(repository, "HEAD", path, hideWhitespace);

            expect(numbered).toMatchObject([[path, { path, staged: [], unstaged: [] }]]);
            expect(inHead(had.length, numbered[0]?.[1].toHead)).toStrictEqual(
              had.map((line) => numberOf(line, has)),
            );
          });
        },
      ),
      { numRuns: 60 },
    );
  },
  timeout,
);

const asked = { hideWhitespace: false, commentable: true };

test("a file of an earlier commit renamed since, and again by the uncommitted changes, is numbered at the path those have it at, with its lines as HEAD has them", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\ntwo\nthree\nfour\n");
    writeFile(repository, "same.txt", "one\n");

    const to = commit(repository, "Before");

    deleteFile(repository, "a.txt");
    writeFile(repository, "b.txt", "zero\none\ntwo\nfour\n");
    commit(repository, "Rename");
    runGit(repository, ["mv", "b.txt", "c.txt"]);

    const paths = ["a.txt", "same.txt", "b.txt"];
    const numbered = await numberingOf({ directory: repository, to, paths, ...asked });

    expect(numbered).toMatchObject([
      ["a.txt", { path: "c.txt", staged: [], unstaged: [] }],
      ["same.txt", { path: "same.txt", staged: [], unstaged: [] }],
      ["b.txt", { path: "c.txt" }],
    ]);
    expect(inHead(4, numbered[0]?.[1].toHead)).toStrictEqual([2, 3, undefined, 4]);
    expect(numbered[1]?.[1]).not.toHaveProperty("toHead");
  });
});

test("a file of an earlier commit that HEAD has as a binary file, which numbers no lines, isn't numbered, though the uncommitted changes leave it as it is, and another they change is", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");
    writeFile(repository, "b.txt", "one\n");

    const to = commit(repository, "Before");

    writeFile(repository, "a.txt", Buffer.from([0x00, 0x0a]));
    writeFile(repository, "b.txt", "zero\none\n");
    commit(repository, "Since");
    writeFile(repository, "b.txt", "zero\none\ntwo\n");

    const paths = ["a.txt", "b.txt"];
    const numbered = await numberingOf({ directory: repository, to, paths, ...asked });

    expect(numbered.map(([path]) => path)).toStrictEqual(["b.txt"]);
  });
});

test("no file is numbered while HEAD has no commit, as on an orphan branch", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");

    const to = commit(repository, "Before");

    runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/orphan"]);

    await expect(
      numberingOf({ directory: repository, to, paths: ["a.txt"], ...asked }),
    ).resolves.toStrictEqual([]);
  });
});

test("no file is numbered where HEAD moves while its uncommitted changes are read, as those are of another commit's lines", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");

    const before = commit(repository, "Before");

    writeFile(repository, "a.txt", "zero\none\n");

    const to = commit(repository, "Since");
    const files = { directory: repository, to, paths: ["a.txt"], ...asked };

    await expect(numberingOf(files)).resolves.toHaveLength(1);

    const monitor = join(repository, ".git", "monitor");

    writeFile(repository, ".git/monitor", `#!/bin/sh\ngit update-ref HEAD ${before}\n`);
    makeExecutable(repository, ".git/monitor");
    runGit(repository, ["config", "core.fsmonitor", monitor]);

    await expect(numberingOf(files)).resolves.toStrictEqual([]);
    expect(hashOf(repository, "HEAD")).toBe(before);
  });
});
