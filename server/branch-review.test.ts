import { rmSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchFiles, commitOnBranch, readBranchOf } from "../test/branch";
import { branchAt, commit, remoteBranch, startOn } from "../test/commits";
import { keepPaseoBase } from "../test/comparison";
import { deleteFile, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { diffAlgorithm } from "../test/staging";

type Branch = Awaited<ReturnType<typeof readBranchOf>>;

type Files = NonNullable<Branch>["files"];

function filesOf(branch: Branch): Files {
  return branch?.files ?? [];
}

const range = "origin/main...HEAD";

// The base the branch is reviewed against, as the bases and the pull request given have it be, and
// the lines the branch added to `a` since it left that.
async function addedTo(repository: string, given: Parameters<typeof readBranchOf>[3]) {
  const branch = await readBranchOf(repository, ["a"], false, given);

  const lines = filesOf(branch).flatMap(({ hunks }) => hunks.flatMap((hunk) => hunk.lines));

  return [branch?.base, lines.filter(({ kind }) => kind === "added").map(({ text }) => text)];
}

// The paths of the files the branch changes since it left the base, as git lists them, of those
// asked for.
function changedPaths(repository: string, asked: readonly string[]): string[] {
  return runGit(repository, ["diff", "--name-only", "-z", range])
    .split("\0")
    .filter((path) => asked.includes(path));
}

// How many lines git counts as added and removed in the file at the path by the branch since it left
// the base: none in one whose changes are all hidden.
function countsIn(repository: string, path: string, hideWhitespace: boolean): string {
  const options = hideWhitespace ? ["--ignore-all-space"] : [];
  const printed = runGit(repository, ["diff", "--numstat", "-z", ...options, range]);
  const counted = /(?<counts>\d+\t\d+)\t(?:\0[^\0]+\0)?(?<path>[^\0]+)\0/gu;
  const file = [...printed.matchAll(counted)].find(({ groups }) => groups?.["path"] === path);

  return file?.groups?.["counts"] ?? "0\t0";
}

// The same counts, of the lines the hunks have.
function countsOf({ hunks }: Files[number]): string {
  const lines = hunks.flatMap((hunk) => hunk.lines);

  const [added, removed] = (["added", "removed"] as const).map(
    (counted) => lines.filter(({ kind }) => kind === counted).length,
  );

  return `${String(added)}\t${String(removed)}`;
}

// The lines HEAD has of those the hunks have, by each one's number there.
function linesInHead({ hunks }: Files[number]): [number, string][] {
  return hunks.flatMap(({ newStart, lines }) =>
    lines
      .filter(({ kind }) => kind !== "removed")
      .map(({ text }, index): [number, string] => [newStart + index, text]),
  );
}

test(
  "reads the lines the branch added to HEAD's files since it left the base, as git diff has them, however the base has moved on, and whatever's uncommitted",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        branchFiles,
        diffAlgorithm,
        fc.boolean(),
        fc.nat(3),
        async (files, algorithm, hideWhitespace, left) => {
          await inRepository(async (repository) => {
            commitOnBranch(repository, files, algorithm);

            const asked = files.toSpliced(left, 1).map(({ path }) => path);
            const branch = await readBranchOf(repository, asked, hideWhitespace);
            const read = filesOf(branch);

            const inHead = new Map(
              files.map(({ path, versions }) => [path, String(versions.index).split("\n")]),
            );

            expect(branch).toHaveProperty("base", "origin/main");
            expect(read.map(({ path }) => path)).toStrictEqual(changedPaths(repository, asked));

            for (const file of read) {
              const lines = linesInHead(file);

              expect(countsOf(file)).toBe(countsIn(repository, file.path, hideWhitespace));
              expect(lines).toStrictEqual(
                lines.map(([number]) => [number, inHead.get(file.path)?.[number - 1]]),
              );
            }
          });
        },
      ),
      { numRuns: 60 },
    );
  },
  timeout,
);

test("a file the branch renames is at the path it has it at, with the lines it changes there", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    writeFile(repository, "old", "a\nb\nc\nd\n");
    commit(repository);
    branchAt(repository, "work");
    deleteFile(repository, "old");
    writeFile(repository, "new", "a\nb\nC\nd\n");
    commit(repository);

    await expect(readBranchOf(repository, ["old", "new"])).resolves.toMatchObject({
      base: "main",
      files: [
        {
          path: "new",
          hunks: [
            {
              lines: [
                { kind: "context", text: "a" },
                { kind: "context", text: "b" },
                { kind: "removed", text: "c" },
                { kind: "added", text: "C" },
                { kind: "context", text: "d" },
              ],
            },
          ],
        },
      ],
    });
  });
});

test("the branch is reviewed against the default base, as the one Paseo keeps for the worktree", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commit(repository);
    remoteBranch(repository, "origin/main");
    writeFile(repository, "a", "a\nb\n");
    commit(repository);
    remoteBranch(repository, "origin/next");
    writeFile(repository, "a", "a\nb\nc\n");
    commit(repository);
    keepPaseoBase(repository, "refs/remotes/origin/next");

    await expect(readBranchOf(repository, ["a"])).resolves.toMatchObject({
      base: "origin/next",
      files: [{ hunks: [{ lines: [{ text: "a" }, { text: "b" }, { kind: "added", text: "c" }] }] }],
    });
  });
});

test("the branch is reviewed against the base kept for it, before its pull request's, before Paseo's, as a comparison with the default base is", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");
    writeFile(repository, "a", "a\n");
    commit(repository);

    for (const [name, content] of [
      ["origin/paseo", "a\nb\n"],
      ["origin/into", "a\nb\nc\n"],
      ["origin/kept", "a\nb\nc\nd\n"],
    ] as const) {
      writeFile(repository, "a", content);
      commit(repository);
      remoteBranch(repository, name);
    }

    writeFile(repository, "a", "a\nb\nc\nd\ne\n");
    commit(repository);
    keepPaseoBase(repository, "refs/remotes/origin/paseo");

    const pullRequest = { number: 1, branch: "work", base: "into", repository: "owner/name" };
    const bases = { "refs/heads/work": "refs/remotes/origin/kept" };

    await expect(addedTo(repository, { bases, pullRequest })).resolves.toStrictEqual([
      "origin/kept",
      ["e"],
    ]);
    await expect(addedTo(repository, { pullRequest })).resolves.toStrictEqual([
      "origin/into",
      ["d", "e"],
    ]);
    await expect(
      addedTo(repository, { bases: { "refs/heads/other": "refs/remotes/origin/kept" } }),
    ).resolves.toStrictEqual(["origin/paseo", ["c", "d", "e"]]);
  });
});

test("there's no branch to review without a base, before its first commit, or where it has none in common with the base", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");
    writeFile(repository, "a", "a\n");
    commit(repository);

    await expect(readBranchOf(repository, ["a"])).resolves.toBeNull();

    remoteBranch(repository, "origin/main");
    runGit(repository, ["checkout", "--quiet", "--orphan", "other"]);

    await expect(readBranchOf(repository, ["a"])).resolves.toBeNull();

    writeFile(repository, "a", "b\n");
    commit(repository);

    await expect(readBranchOf(repository, ["a"])).resolves.toBeNull();
  });
});

test("a file whose diff can't be read is left out, and the others are read", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    commit(repository);
    branchAt(repository, "work");
    writeFile(repository, "a", "a\n");
    writeFile(repository, "b", "b\n");
    commit(repository);

    const blob = runGit(repository, ["rev-parse", "HEAD:a"]).trim();

    rmSync(join(repository, ".git", "objects", blob.slice(0, 2), blob.slice(2)));

    await expect(readBranchOf(repository, ["a", "b"])).resolves.toMatchObject({
      files: [{ path: "b", hunks: [{ lines: [{ kind: "added", text: "b" }] }] }],
    });
  });
});
