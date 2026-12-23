import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { keepWorktreeRpc } from "../shared/snapshots";
import { indexOf, withIndexCopy } from "./changes";
import { git } from "./git";
import { gitPathOf } from "./repository";

// The worktree as a review was sent of it, and as it is now, are kept as trees, in object
// directories of Better Diff's own in the worktree's git directory: not among the repository's
// objects, where `git gc` prunes a tree no ref names, nor under a ref, which `git log --all` shows.
// Each has every object its tree takes that the repository hasn't, so any other can go without it.
type Kind = "reviewed" | "now";

// How many object directories of each kind are kept, the latest: enough of the reviewed worktrees
// for one whose review then couldn't be sent not to be the end of the one before, or a review of
// the worktree sent from another workspace. The worktree as it is now takes one for each hour it's
// read in, so that what's no longer in it goes, and the last hour's is still there for a view that
// has yet to hear of a change.
const kept: Record<Kind, number> = { reviewed: 16, now: 2 };

const anHour = 3_600_000;

async function directoryOf(directory: string, kind: Kind): Promise<string> {
  return join(dirname(await indexOf(directory)), "better-diff", kind);
}

// Removes all but the latest of the object directories in the one given, by their names, which
// start with when each was made. One that can't be removed, as where another review sent at once
// has removed it, keeps nothing from being kept.
async function removeOld(stores: string, kind: Kind): Promise<void> {
  const names = await readdir(stores);

  await Promise.allSettled(
    names
      .toSorted()
      .slice(0, -kept[kind])
      .map(async (name) => {
        await rm(join(stores, name), { recursive: true });
      }),
  );
}

// Writes the worktree as a tree, of every file git doesn't ignore, with those of its objects the
// repository hasn't in the object directory, and gives its hash. The index given, a copy of the
// repository's, has every file in it then. A file git can't read is as the index has it.
async function writeTree(directory: string, index: string, store: string): Promise<string> {
  const into = { index, store, alternates: [await gitPathOf(directory, "objects")] };

  await git(directory, "add", ["--all", "--sparse", "--ignore-errors"], [], into);

  // Stryker disable next-line ArrayDeclaration: git write-tree takes no paths, and ignores any.
  const tree = await git(directory, "write-tree", [], [], into);

  return tree.toString().trim();
}

// Writes the worktree as a tree, as writeTree does, in an object directory of its own, which goes
// where that fails.
async function writeOwnTree(directory: string, index: string, store: string): Promise<string> {
  try {
    const tree = await writeTree(directory, index, store);

    return tree;
  } catch (error) {
    await rm(store, { recursive: true });

    throw error;
  }
}

export async function keepWorktree({
  directory,
}: RpcInput<typeof keepWorktreeRpc>): Promise<RpcOutput<typeof keepWorktreeRpc>> {
  const tree = await withIndexCopy(directory, async (index) => {
    const stores = await directoryOf(directory, "reviewed");

    await mkdir(stores, { recursive: true });

    const store = await mkdtemp(join(stores, `${Date.now()}-`));

    const written = await writeOwnTree(directory, index, store);

    await rename(store, `${store}-${written}`);
    await removeOld(stores, "reviewed");

    return written;
  });

  return { tree };
}

// The object directories in the one of the kind, if there are any.
async function storesOf(directory: string, kind: Kind): Promise<string[]> {
  const stores = await directoryOf(directory, kind);
  const names = await readdir(stores).catch(() => []);

  return names.map((name) => join(stores, name));
}

// The tree of the worktree reviewed that the object directory was made for.
function treeOf(store: string): string {
  return store.slice(store.lastIndexOf("-") + 1);
}

// A worktree kept as a tree, as a review was sent of it, and the object directories that have it,
// the latest last: several, where it was the same as each of several reviews was sent of it.
export interface Kept {
  kept: string;
  store: string;
  stores: readonly string[];
}

// The worktree kept as the tree, if one is.
export async function keptAs(
  directory: string,
  tree: string | undefined,
): Promise<Kept | undefined> {
  const stores = await storesOf(directory, "reviewed");
  const having = stores.filter((store) => treeOf(store) === tree).toSorted();
  const store = having.at(-1);

  return store === undefined ? undefined : { kept: treeOf(store), store, stores: having };
}

// What says, in the object directory of a worktree reviewed, that the tree is that worktree's but
// for files as they were marked since.
function markOf(store: string, tree: string): string {
  return join(store, `from-${tree}`);
}

// The object directories that have what the repository hasn't of the worktree as it was read in the
// last hour it was.
export async function nowStores(directory: string): Promise<string[]> {
  const stores = await storesOf(directory, "now");

  return stores;
}

// Has diffs from the tree, which the object directory of a worktree reviewed has, read as those from
// that worktree are.
export async function diffedFrom(store: string, tree: string): Promise<void> {
  // Stryker disable next-line StringLiteral: that the file is there is all that's read of it.
  await writeFile(markOf(store, tree), "");
}

// The object directories that have the objects the repository hasn't of a worktree kept as the tree,
// or of one with files as they were marked since, and of the worktree since, for a diff that goes
// from the one to the other. None for a diff that goes from anything else, as a commit.
export async function storesFrom(directory: string, from: string): Promise<string[]> {
  const stores = await storesOf(directory, "reviewed");

  const reviewed = stores.filter(
    (store) => treeOf(store) === from || existsSync(markOf(store, from)),
  );

  return reviewed.length === 0 ? [] : [...reviewed, ...(await nowStores(directory))];
}

// The worktree as it is now, as a tree, and the object directories that have what the repository
// hasn't of it.
export interface Now {
  tree: string;
  stores: string[];
}

export async function worktreeNow(directory: string): Promise<Now> {
  const tree = await withIndexCopy(directory, async (index) => {
    const stores = await directoryOf(directory, "now");
    const store = join(stores, String(Math.floor(Date.now() / anHour)));

    await mkdir(store, { recursive: true });

    const written = await writeTree(directory, index, store);

    await removeOld(stores, "now");

    return written;
  });

  return { tree, stores: await nowStores(directory) };
}
