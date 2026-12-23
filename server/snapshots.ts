import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { keepWorktreeRpc, worktreeSinceRpc } from "../shared/snapshots";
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

async function reviewedStores(directory: string, tree: string): Promise<string[]> {
  const stores = await storesOf(directory, "reviewed");

  return stores.filter((store) => store.endsWith(`-${tree}`));
}

// The object directories that have the objects the repository hasn't of a worktree kept as the tree,
// and of the worktree since, for a diff that goes from the one to the other. None for a diff that
// goes from anything else, as a commit.
export async function storesFrom(directory: string, from: string): Promise<string[]> {
  const reviewed = await reviewedStores(directory, from);

  return reviewed.length === 0 ? [] : [...reviewed, ...(await storesOf(directory, "now"))];
}

export async function readWorktreeSince({
  directory,
  kept: tree,
}: RpcInput<typeof worktreeSinceRpc>): Promise<RpcOutput<typeof worktreeSinceRpc>> {
  const reviewed = await reviewedStores(directory, tree);

  if (reviewed.length === 0) {
    return { now: null };
  }

  const now = await withIndexCopy(directory, async (index) => {
    const stores = await directoryOf(directory, "now");
    const store = join(stores, String(Math.floor(Date.now() / anHour)));

    await mkdir(store, { recursive: true });

    const written = await writeTree(directory, index, store);

    await removeOld(stores, "now");

    return written;
  });

  return { now };
}
