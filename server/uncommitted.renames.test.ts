import { expect, test } from "vitest";

import {
  commitAll,
  deleteFile,
  inRepository,
  makeUnreadable,
  runGit,
  writeFile,
} from "../test/repository";
import { commitTen, kindsOf, readA } from "../test/uncommitted";
import { readDiff } from "./diff";
import { uncommittedOf } from "./uncommitted";

test("a committed file the index renames is numbered at the path it has there, by the diffs that rename it", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    runGit(repository, ["mv", "a.txt", "b.txt"]);
    writeFile(repository, "b.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\nten\n");
    runGit(repository, ["add", "b.txt"]);
    writeFile(repository, "b.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\nten\n");

    const { review } = await readA(repository);
    const asked = { directory: repository, path: "b.txt", expand: true };
    const staged = await readDiff({ ...asked, side: "staged" });
    const unstaged = await readDiff({ ...asked, side: "unstaged" });

    expect(staged.renamedFrom).toBe("a.txt");
    expect(review).toStrictEqual({
      path: "b.txt",
      staged: kindsOf(staged.hunks),
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.staged).toHaveLength(1);
    expect(review?.unstaged).toHaveLength(1);
  });
});

test("a committed file the index only renames, with nothing else uncommitted, is numbered at the path it has there, as it is", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "one\n");
    commitAll(repository);
    runGit(repository, ["mv", "a.txt", "b.txt"]);

    const { review } = await readA(repository);

    expect(review).toStrictEqual({ path: "b.txt", staged: [], unstaged: [] });
  });
});

test("a committed file moved in the worktree is numbered at the path it has there, by the diff that renames it", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    deleteFile(repository, "a.txt");
    writeFile(repository, "b.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");

    const { review } = await readA(repository);

    const unstaged = await readDiff({
      directory: repository,
      path: "b.txt",
      side: "unstaged",
      expand: true,
    });

    expect(unstaged.renamedFrom).toBe("a.txt");
    expect(review).toStrictEqual({
      path: "b.txt",
      staged: [],
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.unstaged).toHaveLength(1);
  });
});

test("a committed file git status lists another as copied from, but not renamed, is numbered at its own path", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    runGit(repository, ["config", "status.renames", "copies"]);
    writeFile(repository, "b.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    writeFile(repository, "a.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    runGit(repository, ["add", "a.txt", "b.txt"]);

    const { review } = await readA(repository);

    const staged = await readDiff({
      directory: repository,
      path: "a.txt",
      side: "staged",
      expand: true,
    });

    expect(runGit(repository, ["status", "--porcelain"])).toContain("C  a.txt -> b.txt");
    expect(review).toStrictEqual({
      path: "a.txt",
      staged: kindsOf(staged.hunks),
      unstaged: [],
    });
    expect(review?.staged).toHaveLength(1);
  });
});

test("a committed file moved in the worktree is numbered at the path it has there, though git status lists a copy of it in the index first", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    runGit(repository, ["config", "status.renames", "copies"]);
    writeFile(repository, "b.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    writeFile(repository, "a.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    runGit(repository, ["add", "a.txt", "b.txt"]);
    deleteFile(repository, "a.txt");
    writeFile(repository, "c.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\nten\n");

    const { review } = await readA(repository);
    const asked = { directory: repository, path: "c.txt", expand: true };
    const staged = await readDiff({ ...asked, side: "staged" });
    const unstaged = await readDiff({ ...asked, side: "unstaged" });

    expect(runGit(repository, ["status", "--porcelain"])).toContain("C  a.txt -> b.txt");
    expect(unstaged.renamedFrom).toBe("a.txt");
    expect(review).toStrictEqual({
      path: "c.txt",
      staged: kindsOf(staged.hunks),
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.unstaged).toHaveLength(1);
  });
});

test("a committed file the index renames isn't numbered where the changes of the file it's renamed to can't be read, nor at its own path", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    runGit(repository, ["mv", "a.txt", "b.txt"]);
    writeFile(repository, "b.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    makeUnreadable(repository, "b.txt");

    const read = await readA(repository);

    expect(runGit(repository, ["status", "--porcelain"])).toContain("RM a.txt -> b.txt");
    expect(read).toMatchObject({ kind: "text", added: 10 });
    expect(read).not.toHaveProperty("review");
  });
});

// What git status lists of `b.txt`, moved in the worktree from `a.txt`.
const movedToB = {
  path: "b.txt",
  untracked: false,
  repository: undefined,
  intentToAdd: true,
  staged: false,
  modified: true,
  deleted: false,
  original: "a.txt",
  indexBlob: undefined,
};

test("a committed file git status lists as moved in the worktree isn't numbered where the changes of the file it's moved to can't be read, which would tell whether it's renamed, nor at its own path", () => {
  const read = { entries: [movedToB], staged: new Map(), unstaged: new Map([["b.txt", null]]) };

  expect(uncommittedOf(read, "a.txt")).toBeUndefined();
  expect(uncommittedOf({ ...read, unstaged: new Map() }, "a.txt")).toStrictEqual({
    path: "a.txt",
    staged: [],
    unstaged: [],
  });
});
