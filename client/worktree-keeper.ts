import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { keepReviewedRpc, keepWorktreeRpc } from "../shared/snapshots";
import type { WorktreeKeeper } from "./feedback";

// What asks the plugin's server to keep a worktree as it is, and then as the one reviewed.
interface KeepingRpcs {
  keepWorktree: (
    input: RpcInput<typeof keepWorktreeRpc>,
  ) => Promise<RpcOutput<typeof keepWorktreeRpc>>;
  keepReviewed: (
    input: RpcInput<typeof keepReviewedRpc>,
  ) => Promise<RpcOutput<typeof keepReviewedRpc>>;
}

// What keeps the worktree in the directory.
export function worktreeKeeper(
  directory: string,
  { keepWorktree, keepReviewed }: KeepingRpcs,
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
  };
}
