import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { basesIn, keepBaseRpc, sameBases } from "../shared/kept-base";
import type { Bases } from "../shared/kept-base";
import type { Picked } from "./comparison";
import { afterKept } from "./picker";
import type { KeptBase } from "./picker";

// Changes what a tab picked, from what it has picked then.
type ChangePicked = (change: (picked: Picked) => Picked) => void;

// The bases the workspace keeps, by the branches they're kept for, and what has it keep another or
// forget one, and once it has, the tab pick what it does then, or says why it couldn't.
export interface BasesState {
  kept: Bases;
  onKeep: (kept: KeptBase, onPicked: ChangePicked) => void;
}

interface WorkspaceBasesProps {
  workspace: string;
  // The worktree's.
  directory: string;
  // What compares with them.
  children: (bases: BasesState) => ReactNode;
}

// The bases kept on the workspace, as the plugin's server keeps them, so that they're the bases in
// its other tabs too, and on the host's other clients, as Paseo tells each of them of the
// workspace's metadata.
export function WorkspaceBases({ workspace, directory, children }: WorkspaceBasesProps): ReactNode {
  const toast = useToast();
  const keepBase = useRpc(keepBaseRpc);
  const kept = useWorkspace(workspace, (each) => basesIn(each.metadata), sameBases) ?? {};

  const keep = useMutation({
    mutationFn: async (given: { base: KeptBase; onPicked: ChangePicked }) => {
      await keepBase({ workspace, directory, ...given.base });
    },
    onSuccess: (_, { base, onPicked }) => {
      onPicked((picked) => afterKept(picked, base));
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (
    <>
      {children({
        kept,
        onKeep: (base, onPicked) => {
          keep.mutate({ base, onPicked });
        },
      })}
    </>
  );
}
