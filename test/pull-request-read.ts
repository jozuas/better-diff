import type { RpcOutput } from "@getpaseo/plugin";

import { pullRequestsRead } from "../server/pull-requests";
import { inTurns } from "../server/workspace-metadata";
import type { Metadata } from "../shared/kept-review";
import { pullRequestRpc } from "../shared/pull-request";

type Host = Parameters<ReturnType<typeof pullRequestsRead>>[1]["paseo"];

// What Paseo has read of a workspace.
export type WorkspaceRead = Awaited<ReturnType<ReturnType<Host["workspaces"]["ref"]>["refresh"]>>;

type Read = RpcOutput<typeof pullRequestRpc>;

export type IsOwn = Parameters<typeof pullRequestsRead>[1];

export type Keep = ReturnType<Host["workspaces"]["ref"]>["setMetadata"];

// Whose a pull request is that's never been read.
function unknown(): undefined {}

// What lets a workspace keep all it's to.
async function keepsAll(): Promise<void> {
  await Promise.resolve();
}

// What the plugin's server reads of the workspace `w`, or another, as the RPC's schema gives it, where
// Paseo has read this of it by then.
export interface Reading {
  read: (workspace: WorkspaceRead, id?: string) => Promise<Read>;
  // How many times what the workspaces keep has changed.
  changes: () => number;
  // Has the plugin's server start again, with what the workspaces keep.
  restart: () => void;
}

// The same, with whose pull requests have been read to be, and what hears of each change to what a workspace
// keeps, which it doesn't keep where that fails.
export function reading(isOwn: IsOwn = unknown, keep: Keep = keepsAll): Reading {
  let readPullRequest = pullRequestsRead(inTurns(), isOwn);
  const kept = new Map<string, Metadata>();
  let changes = 0;

  return {
    read: async (workspace, id = "w") => {
      const read = await readPullRequest(pullRequestRpc.input.parse({ workspace: id }), {
        paseo: {
          workspaces: {
            ref: (asked) => ({
              refresh: async () => {
                await Promise.resolve();

                return asked === id && workspace !== null
                  ? { ...workspace, metadata: kept.get(id) }
                  : null;
              },
              setMetadata: async (patch) => {
                await keep(patch);
                kept.set(asked, { ...kept.get(asked), ...patch });
                changes += 1;
              },
            }),
          },
        },
      });

      return pullRequestRpc.output.parse(read);
    },
    changes: () => changes,
    restart: () => {
      readPullRequest = pullRequestsRead(inTurns(), isOwn);
    },
  };
}
