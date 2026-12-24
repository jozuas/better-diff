import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { pullRequest } from "../shared/pull-request";
import type { PullRequest, pullRequestRpc } from "../shared/pull-request";
import { repositoryAt } from "../shared/remote-urls";
import { git } from "./git";

// What of a workspace, as Paseo's API gives it, says which pull request its branch has. It has
// neither part until Paseo has read the worktree's git state, and no pull request where the branch
// has none, or Paseo isn't signed in to the host it's on.
interface WorkspaceRead {
  gitRuntime?: { currentBranch?: string | null | undefined } | null | undefined;
  githubRuntime?:
    | {
        pullRequest?:
          | {
              number?: number | undefined;
              // `open`, `merged`, or `closed` without being merged.
              state: string;
              baseRefName: string;
              repoOwner?: string | undefined;
              repoName?: string | undefined;
            }
          | null
          | undefined;
      }
    | null
    | undefined;
}

// What of Paseo's API the plugin's server reads a workspace with.
interface Host {
  workspaces: { ref: (workspace: string) => { refresh: () => Promise<WorkspaceRead | null> } };
}

// The pull request of the workspace's branch, but for one closed without being merged, as its
// branch isn't going into its base any more.
function pullRequestOf({ gitRuntime, githubRuntime }: WorkspaceRead): PullRequest | null {
  const { number, state, baseRefName, repoOwner, repoName } = githubRuntime?.pullRequest ?? {};

  const repository =
    repoOwner === undefined || repoName === undefined ? undefined : `${repoOwner}/${repoName}`;

  const found = pullRequest.safeParse({
    number,
    branch: gitRuntime?.currentBranch,
    base: baseRefName,
    repository,
  });

  return found.success && state !== "closed" ? found.data : null;
}

export async function readPullRequest(
  { workspace }: RpcInput<typeof pullRequestRpc>,
  { paseo }: { paseo: Host },
): Promise<RpcOutput<typeof pullRequestRpc>> {
  const read = (await paseo.workspaces.ref(workspace).refresh()) ?? {};

  return {
    read: Boolean(read.gitRuntime && read.githubRuntime),
    pullRequest: pullRequestOf(read),
  };
}

// The branches here that can be the base of the pull request, by their full names, the likeliest
// first: those of the remotes of the repository it's in, whose URLs name it, then `origin`'s, as
// where the URL goes by another name, and then the local one.
export async function pullRequestBases(
  directory: string,
  { base, repository }: PullRequest,
): Promise<string[]> {
  const output = await git(directory, "config", [
    "--null",
    "--get-regexp",
    String.raw`^remote\..*\.url$`,
  ]);

  // Each remote's, as `remote.origin.url`, a newline, and its URL.
  const remotes = output
    .toString()
    .split("\0")
    .filter(
      (entry) => repositoryAt(entry.slice(entry.indexOf("\n") + 1)) === repository.toLowerCase(),
    )
    .map((entry) => entry.slice("remote.".length, entry.indexOf(".url\n")));

  return [
    ...[...remotes, "origin"].map((remote) => `refs/remotes/${remote}/${base}`),
    `refs/heads/${base}`,
  ];
}
