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

// The path the file at the path in HEAD has where the branch left the base, as git pairs the files
// the branch renames.
function pathInBase(repository: string, path: string): string {
  const printed = runGit(repository, ["diff", "--find-renames", "--name-status", "-z", range]);
  const renamed = /R\d+\0(?<from>[^\0]+)\0(?<to>[^\0]+)\0/gu;
  const pair = [...printed.matchAll(renamed)].find(({ groups }) => groups?.["to"] === path);

  return pair?.groups?.["from"] ?? path;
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

// The lines of a file as the branch has it in HEAD, and as it had it where it left the base, by the
// file read: HEAD's, and those with each hunk's changes undone, from the last one, so that the ones
// before it stay where the hunks have them.
function versionsOf({ hunks, contents }: Files[number]): Record<"head" | "base", string[]> {
  const head = contents.map(({ text }) => text);
  const base = [...head];

  for (const { newStart, lines } of hunks.toReversed()) {
    const added = lines.filter(({ kind }) => kind !== "removed");
    const removed = lines.filter(({ kind }) => kind !== "added");
    // A hunk without lines of HEAD's comes after the line git numbers it by.
    const at = added.length === 0 ? newStart : newStart - 1;

    base.splice(at, added.length, ...removed.map(({ text }) => text));
  }

  return { head, base };
}

// The lines git has of the file at the path in the revision, none where that doesn't have it.
function linesIn(repository: string, revision: string, path: string): string[] {
  const listed = runGit(repository, ["ls-tree", "-z", revision, "--", path]);

  if (listed === "") {
    return [];
  }

  const text = runGit(repository, ["show", `${revision}:${path}`]);

  return text.split("\n").slice(0, text.endsWith("\n") || text === "" ? -1 : undefined);
}

// The lines, without the whitespace that hiding its changes leaves out, where it does.
function comparable(lines: readonly string[], hideWhitespace: boolean): string[] {
  return lines.map((line) => (hideWhitespace ? line.replaceAll(/[\t\r ]/gu, "") : line));
}

test(
  "reads the lines of each file asked for in HEAD, and where the branch left the base, with those it added and removed as git diff counts them, however the base has moved on, and whatever's uncommitted",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        branchFiles,
        diffAlgorithm,
        fc.boolean(),
        fc.nat(3),
        async (files, algorithm, hideWhitespace, unasked) => {
          await inRepository(async (repository) => {
            commitOnBranch(repository, files, algorithm);

            const asked = files.toSpliced(unasked, 1).map(({ path }) => path);
            const branch = await readBranchOf(repository, asked, hideWhitespace);
            const read = filesOf(branch);
            const left = runGit(repository, ["merge-base", "origin/main", "HEAD"]).trim();

            expect(branch).toMatchObject({
              base: "origin/main",
              mergeBase: { ref: "refs/remotes/origin/main", commit: left },
            });
            expect(read.map(({ path }) => path)).toStrictEqual(asked);

            for (const file of read) {
              const { head, base } = versionsOf(file);
              const inBase = linesIn(repository, left, pathInBase(repository, file.path));

              expect(countsOf(file)).toBe(countsIn(repository, file.path, hideWhitespace));
              expect(head).toStrictEqual(linesIn(repository, "HEAD", file.path));
              expect(comparable(base, hideWhitespace)).toStrictEqual(
                comparable(inBase, hideWhitespace),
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

test("a file the branch renames is at the path it has it at, with the lines it changes there, and as deleted at the path it had", async () => {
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
          path: "old",
          hunks: [{ lines: Array.from("abcd", (text) => ({ kind: "removed", text })) }],
        },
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

    const pullRequest = {
      number: 1,
      branch: "work",
      base: "into",
      repository: "owner/name",
      host: "github.com",
      isGitHub: true,
    };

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
