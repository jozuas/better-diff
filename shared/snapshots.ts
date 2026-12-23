import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { hash } from "./comparison";

// Keeps the worktree as it is, as a review of it is about to be sent, for the changes since to be
// read from.
export const keepWorktreeRpc = defineRpc({
  name: "worktree.keep",
  input: z.object({ directory: z.string() }),
  // The tree it's kept as, by its hash, of every file git doesn't ignore.
  output: z.object({ tree: hash }),
});

export const worktreeSinceRpc = defineRpc({
  name: "worktree.since",
  // The tree a worktree was kept as.
  input: z.object({ directory: z.string(), kept: hash }),
  // The tree of the worktree as it is now, which commits.files and commits.diff take with the one
  // kept, as they take two commits. None where that one's no longer kept, or never was in this
  // worktree.
  output: z.object({ now: hash.nullable() }),
});
