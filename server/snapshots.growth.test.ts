import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { listFiles } from "../test/committed";
import { commitAll, inRepository, runGit, writeFile } from "../test/repository";
import { changedSince, keep, treeNow } from "../test/snapshots";

// The worktree since a review is kept anew each hour, so all of a test is within one.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T12:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

function directoryNow(repository: string): string {
  return join(repository, ".git", "better-diff", "now");
}

// The names of the object directories kept of the worktree since.
function stores(repository: string): string[] {
  return readdirSync(directoryNow(repository)).toSorted();
}

// How many bytes the files in what's kept of the worktree since take, however deep.
function bytesNow(repository: string): number {
  return readdirSync(directoryNow(repository), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => statSync(join(entry.parentPath, entry.name)).size)
    .reduce((sum, size) => sum + size, 0);
}

// Reads the worktree since the review as many times, each after a line's been added to the file, and
// gives the trees it's read as, and the bytes kept of it after each.
async function readAppended(
  repository: string,
  kept: string,
  path: string,
  times: number,
): Promise<{ tree: string; bytes: number }[]> {
  if (times === 0) {
    return [];
  }

  appendFileSync(join(repository, path), "line\n");

  const tree = String(await treeNow(repository, kept));
  const read = { tree, bytes: bytesNow(repository) };

  return [read, ...(await readAppended(repository, kept, path, times - 1))];
}

const megabyte = 1_000_000;

// Adds a file whose contents git can't make smaller, so that each version of it that's kept takes as
// much as it does.
function writeLog(repository: string, bytes: number): void {
  writeFileSync(join(repository, "log"), randomBytes(bytes));
}

test("a large file that changes over and over within an hour takes the room of a few of its versions, not of each, and the last ones are still there", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, 8.2 * megabyte);

    const read = await readAppended(repository, kept, "log", 8);

    expect(Math.max(...read.map(({ bytes }) => bytes))).toBeLessThan(36 * megabyte);

    const listed = await Promise.all(
      read.slice(-3).map(async ({ tree }) => {
        const files = await listFiles(repository, kept, tree);

        return files.map(({ path }) => path);
      }),
    );

    expect(listed).toStrictEqual([["log"], ["log"], ["log"]]);
  });
});

test("a large file that stays as it is is kept once, however often another changes", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, 20 * megabyte);
    await readAppended(repository, kept, "a", 5);

    expect(stores(repository)).toHaveLength(1);
    expect(bytesNow(repository)).toBeLessThan(25 * megabyte);
  });
});

test("a large file is read as it changes though something kept of the worktree since is gone as it's read", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, 10 * megabyte);
    await readAppended(repository, kept, "log", 1);

    const [store = ""] = stores(repository);

    symlinkSync("gone", join(directoryNow(repository), store, "tmp_obj_1"));
    await readAppended(repository, kept, "log", 2);

    expect(stores(repository)).toHaveLength(2);
    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["log"]);
  });
});

test("every version of a small file that changes over and over within an hour is still there", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, megabyte / 2);

    const [first] = await readAppended(repository, kept, "log", 24);

    await expect(listFiles(repository, kept, String(first?.tree))).resolves.toHaveLength(1);
    expect(stores(repository)).toHaveLength(1);
  });
});

test("what's kept of the worktree since goes on in the same place while it takes 16 MB or less, and then in another", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    await treeNow(repository, kept);

    const [store = ""] = stores(repository);
    const filler = join(directoryNow(repository), store, "filler");

    writeFileSync(filler, "");
    truncateSync(filler, 16 * megabyte - bytesNow(repository));
    await treeNow(repository, kept);

    expect(stores(repository)).toHaveLength(1);

    appendFileSync(filler, "1");
    await treeNow(repository, kept);

    expect(stores(repository)).toHaveLength(2);
  });
});

// Fills those of the object directories of the worktree since that aren't full, and gives how many
// weren't.
function fill(repository: string): number {
  const fillers = stores(repository)
    .map((store) => join(directoryNow(repository), store, "filler"))
    .filter((filler) => !existsSync(filler));

  for (const filler of fillers) {
    writeFileSync(filler, "");
    truncateSync(filler, 17 * megabyte);
  }

  return fillers.length;
}

// Reads the worktree since the review as many times, each once what's kept of it is full, and gives how
// many object directories with room it had after each.
async function readFull(repository: string, kept: string, times: number): Promise<number[]> {
  if (times === 0) {
    return [];
  }

  await treeNow(repository, kept);

  const filled = fill(repository);

  return [filled, ...(await readFull(repository, kept, times - 1))];
}

test("what's kept of the worktree since goes on in another place each time the last is full, however many there are within an hour", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);
    const filled = await readFull(repository, kept, 12);

    expect(filled).toStrictEqual(Array.from({ length: 12 }, () => 1));
  });
});

// Has git read the file `z`, after any other, through the command.
function filterLast(repository: string, command: string): void {
  runGit(repository, ["config", "filter.last.clean", command]);
  runGit(repository, ["config", "filter.last.required", "true"]);
  writeFile(repository, ".gitattributes", "z filter=last\n");
  writeFile(repository, "z", "z\n");
}

// Reads the worktree since the review as many times, each after a line's been added to its large file,
// and gives why each couldn't be.
async function errorsOf(repository: string, kept: string, times: number): Promise<string[]> {
  if (times === 0) {
    return [];
  }

  const error = await readAppended(repository, kept, "log", 1).then(() => "none", String);

  return [error, ...(await errorsOf(repository, kept, times - 1))];
}

test("a large file that changes over and over takes the room of a few of its versions though the worktree can't be read", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, 8.2 * megabyte);
    filterLast(repository, "false");

    const errors = await errorsOf(repository, kept, 7);

    expect(errors.filter((error) => error.includes("git add failed"))).toHaveLength(7);
    expect(bytesNow(repository)).toBeLessThan(36 * megabyte);
  });
});

test("a worktree with a large file read again while it's first being read is kept in the same place", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);

    writeLog(repository, 20 * megabyte);
    filterLast(repository, "echo >> .git/begun; until [ -e .git/go ]; do sleep 0.01; done; cat");
    writeFile(repository, ".git/begun", "");

    // Reads the worktree, up to its last file until `go` is there.
    async function begin(reads: number): Promise<{ read: Promise<string | null> }> {
      const read = treeNow(repository, kept);

      await vi.waitFor(
        () => {
          expect(readFileSync(join(repository, ".git", "begun"), "utf8")).toHaveLength(reads);
        },
        { timeout: 20_000 },
      );

      return { read };
    }

    const first = await begin(1);
    const second = await begin(2);

    writeFile(repository, ".git/go", "");

    await expect(first.read).resolves.toBe(await second.read);
    expect(stores(repository)).toHaveLength(1);
  });
});
