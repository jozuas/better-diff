import { keepWorktree, readWorktreeSince } from "../server/snapshots";
import { keepWorktreeRpc, worktreeSinceRpc } from "../shared/snapshots";
import { listFiles } from "./committed";

// Keeps the worktree as the RPC's schemas take and give it, and gives the tree it's kept as.
export async function keep(directory: string): Promise<string> {
  const kept = await keepWorktree(keepWorktreeRpc.input.parse({ directory }));

  return keepWorktreeRpc.output.parse(kept).tree;
}

// The tree of the worktree as it is now, as the RPC's schemas take and give it, or null where the
// one given isn't kept.
export async function treeNow(directory: string, kept: string): Promise<string | null> {
  const read = await readWorktreeSince(worktreeSinceRpc.input.parse({ directory, kept }));

  return worktreeSinceRpc.output.parse(read).now;
}

// The files changed since the worktree was kept as the tree, by path, or null where it isn't kept.
export async function changedSince(directory: string, kept: string): Promise<string[] | null> {
  const now = await treeNow(directory, kept);
  const files = now === null ? null : await listFiles(directory, kept, now);

  return files?.map(({ path }) => path) ?? null;
}
