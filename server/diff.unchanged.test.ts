import { expect, test } from "vitest";

import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import { readDiff } from "./diff";

const sides = ["unstaged", "staged"] as const;

test.each(sides)(
  "the %s diff of a file git status doesn't list, as one without uncommitted changes, is unchanged, and has every line of the file, highlighted, once it's asked for them",
  async (side) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a.ts", "const a = 1;\nb\n");
      commitAll(repository);

      const read = { directory: repository, path: "a.ts", side };
      const entire = await readDiff({ ...read, entire: true });

      expect(entire).toMatchObject({ kind: "unchanged", hunks: [], newLines: 2, added: 0 });
      expect(entire.contents.map(({ text }) => text)).toStrictEqual(["const a = 1;", "b"]);
      expect(entire.contents[0]?.runs).toContainEqual([5, "keyword"]);
      await expect(readDiff(read)).resolves.toMatchObject({
        kind: "unchanged",
        contents: [],
        newLines: 0,
      });
    });
  },
);

test("an unchanged diff of a file git status lists, as the staged one of a file changed only in the worktree, has every line of the version it goes to, once they're asked for, as the review reads HEAD's lines from it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");
    commitAll(repository);
    writeFile(repository, "a.txt", "two\n");

    const read = { directory: repository, path: "a.txt", side: "staged" } as const;

    await expect(readDiff({ ...read, entire: true })).resolves.toMatchObject({
      kind: "unchanged",
      contents: [{ text: "one", runs: [] }],
      newLines: 1,
    });
    await expect(readDiff(read)).resolves.toMatchObject({ contents: [], newLines: 0 });
  });
});

test("the diffs of a path git status doesn't list that has changes, as the one a file the index renames had, are as git reads them: the staged one removes its lines, highlighted, and the unstaged one has none", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.ts", "const a = 1;\n");
    commitAll(repository);
    runGit(repository, ["mv", "a.ts", "b.ts"]);

    const read = { directory: repository, path: "a.ts", entire: true };
    const staged = await readDiff({ ...read, side: "staged" });

    expect(staged).toMatchObject({ kind: "text", removed: 1, contents: [], newLines: 0 });
    expect(staged.hunks[0]?.lines[0]?.runs).toContainEqual([5, "keyword"]);
    await expect(readDiff({ ...read, side: "unstaged" })).resolves.toMatchObject({
      kind: "unchanged",
      contents: [],
      newLines: 0,
    });
  });
});

test.each([
  ["a binary file", Buffer.from([0, 1, 2])],
  ["an empty file", Buffer.alloc(0)],
])("the diff of %s without uncommitted changes has no lines", async (_, content) => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", content);
    commitAll(repository);

    await expect(
      readDiff({ directory: repository, path: "a", side: "unstaged", entire: true }),
    ).resolves.toMatchObject({ kind: "unchanged", contents: [], newLines: 0 });
  });
});

test("the diff of a file neither the index nor the worktree has, has no lines", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    await expect(
      readDiff({ directory: repository, path: "gone", side: "unstaged", entire: true }),
    ).resolves.toMatchObject({ kind: "unchanged", contents: [], newLines: 0 });
  });
});

test.each(sides)(
  "the %s diff of a file with merge conflicts, which git diffs without its lines, has none, though they're asked for",
  async (side) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a.txt", "one\n");
      commitAll(repository);
      runGit(repository, ["checkout", "--quiet", "-b", "other"]);
      writeFile(repository, "a.txt", "two\n");
      commitAll(repository);
      runGit(repository, ["checkout", "--quiet", "-"]);
      writeFile(repository, "a.txt", "three\n");
      commitAll(repository);

      expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("Command failed");

      await expect(
        readDiff({ directory: repository, path: "a.txt", side, entire: true }),
      ).resolves.toMatchObject({ kind: "unmerged", contents: [], newLines: 0 });
    });
  },
);
