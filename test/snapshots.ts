import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { markFiles, readReviewed } from "../server/marks";
import { keepReviewed, keepWorktree } from "../server/snapshots";
import type { Mark } from "../shared/review";
import { keepReviewedRpc, keepWorktreeRpc, markRpc, reviewedRpc } from "../shared/snapshots";
import { listFiles } from "./committed";

// Keeps the worktree for a review about to be sent of it, as the RPC's schemas take and give it, and
// gives the tree it's kept as.
export async function keepToSend(directory: string): Promise<string> {
  const kept = await keepWorktree(keepWorktreeRpc.input.parse({ directory }));

  return keepWorktreeRpc.output.parse(kept).tree;
}

// Has the worktree kept as the tree be the one reviewed, once its review's sent, as the RPC's
// schemas take and give it, and gives whether it's kept.
export async function reviewSent(directory: string, tree: string): Promise<boolean> {
  const reviewed = await keepReviewed(keepReviewedRpc.input.parse({ directory, tree }));

  return keepReviewedRpc.output.parse(reviewed).kept;
}

// Keeps the worktree as a review sent of it does, and gives the tree it's kept as.
export async function keep(directory: string): Promise<string> {
  const tree = await keepToSend(directory);

  await reviewSent(directory, tree);

  return tree;
}

// Reads what of the worktree has been reviewed, by the reviews, as the RPC's schemas take and give it.
export async function readSince(
  input: RpcInput<typeof reviewedRpc>,
): Promise<RpcOutput<typeof reviewedRpc>> {
  const read = await readReviewed(reviewedRpc.input.parse(input));

  return reviewedRpc.output.parse(read);
}

// The same, of a review sent of the worktree kept as the tree, if one is given.
export async function readMarked({
  directory,
  kept,
  marks,
}: {
  directory: string;
  kept?: string;
  marks: Mark[];
}): Promise<RpcOutput<typeof reviewedRpc>> {
  const read = await readSince({
    directory,
    starts: kept === undefined ? [] : [{ tree: kept }],
    marks,
  });

  return read;
}

// Marks files as the RPC's schemas take and give them.
export async function markAs(input: RpcInput<typeof markRpc>): Promise<RpcOutput<typeof markRpc>> {
  const made = await markFiles(markRpc.input.parse(input));

  return markRpc.output.parse(made);
}

// The tree of the worktree as it is now, as the RPC's schemas take and give it, or null where the
// one given isn't kept.
export async function treeNow(directory: string, kept: string): Promise<string | null> {
  const { since } = await readMarked({ directory, kept, marks: [] });

  return since?.now ?? null;
}

// The files changed since the worktree was kept as the tree, by path, or null where it isn't kept.
export async function changedSince(directory: string, kept: string): Promise<string[] | null> {
  const now = await treeNow(directory, kept);
  const files = now === null ? null : await listFiles(directory, kept, now);

  return files?.map(({ path }) => path) ?? null;
}

// The contents of the files in the directory, however deep, by path.
function contentsIn(directory: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [path, readFileSync(path).toString("latin1")]),
  );
}

// What Better Diff keeps in the repository's git directory of the worktrees reviewed, by path.
export function reviewedDirectory(repository: string): Record<string, string> {
  return contentsIn(join(repository, ".git", "better-diff", "reviewed"));
}

// Everything in the repository's git directory but what Better Diff keeps there, by path.
export function gitDirectory(repository: string): Record<string, string> {
  const own = join(repository, ".git", "better-diff");

  return Object.fromEntries(
    Object.entries(contentsIn(join(repository, ".git"))).filter(([path]) => !path.startsWith(own)),
  );
}
