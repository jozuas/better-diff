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

// The branches here with the name of the pull request's base, by their full names, the likeliest
// first: those that are it, as last fetched, of the remotes of the repository the pull request is in,
// whose URLs name it, and then its namesakes, which may not be it: `origin`'s, which is another
// repository's where that's a fork, but the same one where the URL goes by another name, as one from
// before it was renamed, and the local one, which can have been left where it was long ago.
export async function pullRequestBases(
  directory: string,
  { base, repository }: PullRequest,
): Promise<["pullRequest" | "namesake", string][]> {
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
    ...remotes.map((remote): ["pullRequest", string] => [
      "pullRequest",
      `refs/remotes/${remote}/${base}`,
    ]),
    ["namesake", `refs/remotes/origin/${base}`],
    ["namesake", `refs/heads/${base}`],
  ];
}
