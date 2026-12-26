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
import type { Changes } from "./file-changes";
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
      headPath: "a.txt",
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

    expect(review).toStrictEqual({
      path: "b.txt",
      headPath: "a.txt",
      staged: [],
      unstaged: [],
    });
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
      headPath: "a.txt",
      staged: [],
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.unstaged).toHaveLength(1);
  });
});

test("a committed file staged and then moved in the worktree is numbered at the path it has there, by its staged diff and the diff that moves it", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    writeFile(repository, "a.txt", "new\nnew\nnew\n1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
    runGit(repository, ["add", "a.txt"]);
    deleteFile(repository, "a.txt");
    writeFile(repository, "b.txt", "new\nnew\nnew\n1\n2\n3\n4\n5\n6\n7\n8\n9\nten\n");

    const { review } = await readA(repository);
    const asked = { directory: repository, expand: true };
    const staged = await readDiff({ ...asked, path: "a.txt", side: "staged" });
    const unstaged = await readDiff({ ...asked, path: "b.txt", side: "unstaged" });

    expect(unstaged.renamedFrom).toBe("a.txt");
    expect(review).toStrictEqual({
      path: "b.txt",
      headPath: "a.txt",
      staged: kindsOf(staged.hunks),
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.staged).toHaveLength(1);
    expect(review?.unstaged).toHaveLength(1);
  });
});

// Has git rename `a.txt` to `b.txt` in the index, with its first line changed, and then moves it
// again, without git, to `c.txt`, with its last line changed too.
function renameThenMove(repository: string): void {
  runGit(repository, ["mv", "a.txt", "b.txt"]);
  writeFile(repository, "b.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
  runGit(repository, ["add", "b.txt"]);
  deleteFile(repository, "b.txt");
  writeFile(repository, "c.txt", "one\n2\n3\n4\n5\n6\n7\n8\n9\nten\n");
}

test("a committed file the index renames, and that's moved again in the worktree, is numbered at the path it has there, by the diff that renames it and the diff that moves it", async () => {
  await inRepository(async (repository) => {
    commitTen(repository);
    renameThenMove(repository);

    const { review } = await readA(repository);
    const asked = { directory: repository, expand: true };
    const staged = await readDiff({ ...asked, path: "b.txt", side: "staged" });
    const unstaged = await readDiff({ ...asked, path: "c.txt", side: "unstaged" });

    expect(staged.renamedFrom).toBe("a.txt");
    expect(unstaged.renamedFrom).toBe("b.txt");
    expect(review).toStrictEqual({
      path: "c.txt",
      headPath: "a.txt",
      staged: kindsOf(staged.hunks),
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.staged).toHaveLength(1);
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
    const asked = { directory: repository, expand: true };
    const staged = await readDiff({ ...asked, path: "a.txt", side: "staged" });
    const unstaged = await readDiff({ ...asked, path: "c.txt", side: "unstaged" });

    expect(runGit(repository, ["status", "--porcelain"])).toContain("C  a.txt -> b.txt");
    expect(unstaged.renamedFrom).toBe("a.txt");
    expect(review).toStrictEqual({
      path: "c.txt",
      headPath: "a.txt",
      staged: kindsOf(staged.hunks),
      unstaged: kindsOf(unstaged.hunks),
    });
    expect(review?.staged).toHaveLength(1);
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
  expect(uncommittedOf({ ...read, unstaged: new Map() }, "a.txt")?.review).toStrictEqual({
    path: "a.txt",
    staged: [],
    unstaged: [],
  });
});

// Changes of a file that rename it from the path, as read, without changes to its lines.
function renamedFrom(path: string): Changes {
  return {
    diff: Buffer.alloc(0),
    renamedFrom: path,
    paths: [],
    untracked: false,
    intentToAdd: false,
    repository: undefined,
  };
}

test("a committed file the index renames, and that git status lists as moved again in the worktree, isn't numbered where the changes of the file it's moved to can't be read, nor at the path the index has it at", () => {
  const read = {
    entries: [
      { ...movedToB, intentToAdd: false, staged: true, modified: false, deleted: true },
      { ...movedToB, path: "c.txt", original: "b.txt" },
    ],
    staged: new Map([["b.txt", renamedFrom("a.txt")]]),
    unstaged: new Map([["c.txt", null]]),
  };

  expect(uncommittedOf(read, "a.txt")).toBeUndefined();
  expect(
    uncommittedOf({ ...read, unstaged: new Map([["c.txt", renamedFrom("b.txt")]]) }, "a.txt"),
  ).toMatchObject({ review: { path: "c.txt" } });
});
