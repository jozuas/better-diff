import { chmodSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { listFiles } from "../test/committed";
import { commitAll, deleteFile, inRepository, runGit, writeFile } from "../test/repository";
import { changedSince, keep, treeNow } from "../test/snapshots";
import { storesFrom } from "./snapshots";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T12:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

const aMinute = 60_000;

function later(minutes: number): void {
  vi.advanceTimersByTime(minutes * aMinute);
}

// The names of the object directories kept of the worktrees reviewed, or of the worktree since.
function stores(repository: string, kind: "reviewed" | "now"): string[] {
  return readdirSync(join(repository, ".git", "better-diff", kind)).toSorted();
}

// Keeps the worktree with each of the contents of a file in turn, a minute apart, and gives the
// trees it's kept as.
async function keepEach(repository: string, contents: readonly string[]): Promise<string[]> {
  const [content, ...others] = contents;

  if (content === undefined) {
    return [];
  }

  writeFile(repository, "a", content);

  const tree = await keep(repository);

  later(1);

  return [tree, ...(await keepEach(repository, others))];
}

// Which of the trees the worktree is still kept as.
async function stillKept(repository: string, trees: readonly string[]): Promise<boolean[]> {
  const now = await Promise.all(
    trees.map(async (tree) => {
      const read = await treeNow(repository, tree);

      return read;
    }),
  );

  return now.map((tree) => tree !== null);
}

const eighteen = Array.from({ length: 18 }, (_, index) => `${index}\n`);

test("keeps the worktree as the last sixteen reviews were sent of it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const trees = await keepEach(repository, eighteen);

    await expect(stillKept(repository, trees)).resolves.toStrictEqual(
      eighteen.map((_, index) => index >= 2),
    );
  });
});

test("keeps the worktree reviewed again as if anew, though it's as it was reviewed before", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const [first = "", ...others] = await keepEach(repository, [
      ...eighteen.slice(0, 15),
      "0\n",
      ...eighteen.slice(15),
    ]);

    await expect(stillKept(repository, [first, ...others])).resolves.toStrictEqual([
      true,
      false,
      false,
      ...others.slice(2).map(() => true),
    ]);
  });
});

test("keeps the last review's worktree though later ones can't be kept, and nothing of those", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);
    const before = stores(repository, "reviewed");

    runGit(repository, ["config", "filter.refuses.clean", "false"]);
    runGit(repository, ["config", "filter.refuses.required", "true"]);
    writeFile(repository, ".gitattributes", "b filter=refuses\n");
    writeFile(repository, "b", "b\n");

    await expect(keep(repository)).rejects.toThrow("git add failed");
    expect(stores(repository, "reviewed")).toStrictEqual(before);

    deleteFile(repository, "b");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual([".gitattributes"]);
  });
});

// Reads the worktree since the review with each of the contents of a file in turn, as many minutes
// apart, and gives the trees it's read as.
async function readEach(
  repository: string,
  kept: string,
  contents: readonly string[],
  minutes: number,
): Promise<string[]> {
  const [content, ...others] = contents;

  if (content === undefined) {
    return [];
  }

  writeFile(repository, "a", content);

  const tree = String(await treeNow(repository, kept));

  later(minutes);

  return [tree, ...(await readEach(repository, kept, others, minutes))];
}

test("keeps the worktree since a review as it was read in the last hour, and goes on without what's older", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);
    const trees = await readEach(repository, kept, ["1\n", "2\n", "3\n", "4\n", "5\n"], 30);

    expect(stores(repository, "now")).toHaveLength(2);

    const listed = await Promise.allSettled(
      trees.map(async (tree) => {
        const files = await listFiles(repository, kept, tree);

        return files;
      }),
    );

    expect(listed.map(({ status }) => status)).toStrictEqual([
      "rejected",
      "rejected",
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
  });
});

test("a diff from the worktree reviewed reads what's kept of it, and of the worktree since, once that's read, and one from anything else neither", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const kept = await keep(repository);
    const top = join(repository, ".git", "better-diff");
    const reviewed = stores(repository, "reviewed").map((name) => join(top, "reviewed", name));

    await expect(storesFrom(repository, kept)).resolves.toStrictEqual(reviewed);

    await treeNow(repository, kept);

    const now = stores(repository, "now").map((name) => join(top, "now", name));

    expect([reviewed.length, now.length]).toStrictEqual([1, 1]);
    await expect(storesFrom(repository, kept)).resolves.toStrictEqual([...reviewed, ...now]);
    await expect(
      storesFrom(repository, runGit(repository, ["rev-parse", "HEAD"]).trim()),
    ).resolves.toStrictEqual([]);
  });
});

test("keeps the worktree as each of the reviews sent at once are of it, though each removes the same old ones", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    await keepEach(repository, eighteen.slice(0, 16));

    const kept = await Promise.all(
      Array.from({ length: 12 }, async () => {
        const tree = await keep(repository);

        return tree;
      }),
    );

    expect(new Set(kept).size).toBe(1);
    await expect(stillKept(repository, kept.slice(0, 1))).resolves.toStrictEqual([true]);
  });
});

test("keeps the worktree though an old one can't be removed", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    await keepEach(repository, eighteen.slice(0, 16));

    const [oldest = ""] = stores(repository, "reviewed");
    const stuck = join(repository, ".git", "better-diff", "reviewed", oldest);

    chmodSync(stuck, 0o500);
    writeFile(repository, "a", "reviewed\n");

    const kept = await keep(repository);

    chmodSync(stuck, 0o700);

    expect(stores(repository, "reviewed")).toContain(oldest);
    await expect(stillKept(repository, [kept])).resolves.toStrictEqual([true]);
  });
});
