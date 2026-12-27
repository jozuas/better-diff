import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { fileVersionsRpc, keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import type { WorktreeKeeper } from "./feedback";

// What asks the plugin's server to keep a worktree as it is, and then as the one reviewed, and what
// versions of files it has.
interface KeepingRpcs {
  keepWorktree: (
    input: RpcInput<typeof keepWorktreeRpc>,
  ) => Promise<RpcOutput<typeof keepWorktreeRpc>>;
  keepReviewed: (
    input: RpcInput<typeof keepReviewedRpc>,
  ) => Promise<RpcOutput<typeof keepReviewedRpc>>;
  readVersions: (
    input: RpcInput<typeof fileVersionsRpc>,
  ) => Promise<RpcOutput<typeof fileVersionsRpc>>;
}

// What keeps the worktree in the directory.
export function worktreeKeeper(
  directory: string,
  { keepWorktree, keepReviewed, readVersions }: KeepingRpcs,
): WorktreeKeeper {
  return {
    keepWorktree: async () => {
      const kept = await keepWorktree({ directory });

      return kept;
    },
    keepReviewed: async (tree) => {
      const reviewed = await keepReviewed({ directory, tree });

      return reviewed;
    },
    readVersions: async (paths) => {
      const read = await readVersions({ directory, paths });

      return read;
    },
  };
}
