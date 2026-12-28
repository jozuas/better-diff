import { isDeepStrictEqual } from "node:util";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

import { keepingOwn, ownIn } from "../shared/kept-own";
import { comingToHave, keepingPulls, pullsIn } from "../shared/kept-pulls";
import type { Metadata } from "../shared/kept-review";
import { pullRequest } from "../shared/pull-request";
import type { PullRequest, pullRequestRpc } from "../shared/pull-request";
import { repositoryAt } from "../shared/remote-urls";
import { dataOf, pullVariables, readOrFailure } from "./github";
import { standing } from "./open-from";
import { madeForPull } from "./paseo-worktree";
import { remotesConfigured, remotesFetched } from "./remotes";
import { unaskedOf } from "./unasked";
import type { InTurn, MetadataPatch } from "./workspace-metadata";

// What of a workspace, as Paseo's API gives it, says which pull request its branch has. It has
// neither part until Paseo has read the worktree's git state, and no pull request where the branch
// has none, or Paseo can't ask the host it's on.
interface WorkspaceRead {
  metadata?: Metadata | undefined;
  workspaceDirectory?: string | undefined;
  // What the host it's on runs, as `github` or `gitlab`. A Paseo that reads only GitHub's doesn't say.
  forge?: string | undefined;
  gitRuntime?: { currentBranch?: string | null | undefined } | null | undefined;
  githubRuntime?:
    | {
        // Whether it's signed in to the host, with what asks it there. A Paseo that doesn't say gives no
        // error either.
        featuresEnabled?: boolean | undefined;
        // Why it couldn't be read, where the host refused, or couldn't be reached.
        error?: { message: string } | null | undefined;
        pullRequest?:
          | {
              number?: number | undefined;
              // Its page's, on its host.
              url: string;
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

// What of Paseo's API the plugin's server reads a workspace with, and keeps things on it.
interface HostWorkspace {
  refresh: () => Promise<WorkspaceRead | null>;
  setMetadata: (patch: MetadataPatch) => Promise<void>;
}

interface Host {
  workspaces: { ref: (workspace: string) => HostWorkspace };
}

// The pull request of the workspace's branch, whether or not it's open still.
function pullRequestOf({
  forge = "github",
  gitRuntime,
  githubRuntime,
}: WorkspaceRead): PullRequest | null {
  const read = githubRuntime?.pullRequest;

  if (!read) {
    return null;
  }

  const { number, url, state, baseRefName, repoOwner, repoName } = read;

  const repository =
    repoOwner === undefined || repoName === undefined ? undefined : `${repoOwner}/${repoName}`;

  const found = pullRequest.safeParse({
    number,
    branch: gitRuntime?.currentBranch,
    base: baseRefName,
    repository,
    host: repositoryAt(url)?.host,
    isGitHub: forge === "github",
  });

  if (!found.success) {
    return null;
  }

  return state === "merged" || state === "closed" ? { ...found.data, state } : found.data;
}

// Whether Paseo gives no pull request as it couldn't ask for one, rather than as there's none.
function isUnasked({ githubRuntime }: WorkspaceRead): boolean {
  return (
    !githubRuntime?.pullRequest &&
    (githubRuntime?.featuresEnabled === false || Boolean(githubRuntime?.error))
  );
}

// A workspace with a branch checked out, whose host Paseo isn't signed in to.
const signedOut = z.object({
  workspaceDirectory: z.string(),
  gitRuntime: z.object({ currentBranch: z.string() }),
  githubRuntime: z.object({ featuresEnabled: z.literal(false) }),
});

// What it takes for Paseo to say which pull request the branch has, where it gives none as it isn't
// signed in to GitHub.
async function neededFor(read: WorkspaceRead): Promise<Pick<Read, "unasked">> {
  const { success, data } = signedOut.safeParse(read);

  const unasked = success
    ? await unaskedOf(data.workspaceDirectory, data.gitRuntime.currentBranch)
    : undefined;

  return unasked === undefined ? {} : { unasked };
}

type Read = RpcOutput<typeof pullRequestRpc>;

type ReadPullRequest = (
  input: RpcInput<typeof pullRequestRpc>,
  context: { paseo: Host },
) => Promise<Read>;

// How long GitHub has to say whether the pull request a branch had is still open, and how long what it
// says of that holds, in milliseconds.
const limit = 5000;
const holds = 60_000;

// The pull request the branch had, as it is on GitHub now, and after it the one given, where that's the
// branch's in place of it, as once it's merged or closed, or where the two aren't of the same branch there.
// While GitHub can't be asked, the branch has the one it had.
async function cameTo(had: PullRequest, given: PullRequest): Promise<PullRequest[]> {
  const read = await readOrFailure(async () => {
    const its = await dataOf({
      host: had.host,
      ...standing,
      variables: pullVariables(had),
      limit,
    });

    return { kind: "read" as const, ...its };
  });

  if (read.kind !== "read") {
    return [read.kind === "refused" ? given : had];
  }

  const { number, branch, repository, host, isGitHub } = had;
  const now = { number, branch, base: read.base, repository, host, isGitHub };

  if (read.state !== "open") {
    return [{ ...now, state: read.state }, given];
  }

  return [read.others.some((each) => each.number === given.number) ? now : given];
}

// Whether GitHub can say of the two whether they're open from one branch, as they're two of a repository's.
function areBeside(one: PullRequest, other: PullRequest): boolean {
  return (
    one.isGitHub &&
    one.host === other.host &&
    one.repository === other.repository &&
    one.number !== other.number
  );
}

// The pull request the branch had before the one given, which that may not have taken the place of: the
// last one that the workspace keeps of the branch, or without one, the one that Paseo made the worktree
// from.
async function hadBefore(
  given: PullRequest,
  kept: PullRequest | undefined,
  directory: string | undefined,
): Promise<PullRequest | undefined> {
  const number =
    kept === undefined && directory !== undefined
      ? await madeForPull(directory, given.branch)
      : undefined;

  const had = number === undefined ? kept : { ...given, number };

  return had !== undefined && areBeside(had, given) ? had : undefined;
}

// Has the workspace keep whether the pull request is the viewer's. Where it can't, the pull request is
// still read, and it's asked to again as that's read again.
async function keepOwn(at: HostWorkspace, of: PullRequest, isOwn: boolean): Promise<void> {
  try {
    await at.setMetadata(keepingOwn(of, isOwn));
  } catch {
    // The next read finds it isn't kept.
  }
}

type IsOwnRead = (pullRequest: PullRequest) => boolean | undefined;

// Whether the pull request is the viewer's, as it was last read of GitHub, which the workspace is had to
// keep, or else as that keeps it.
async function ownOf(
  at: HostWorkspace,
  { metadata }: WorkspaceRead,
  of: PullRequest,
  isOwnRead: IsOwnRead,
): Promise<{ isOwn?: boolean }> {
  const kept = ownIn(metadata, of);
  const isOwn = isOwnRead(of) ?? kept;

  if (isOwn === undefined) {
    return {};
  }

  if (isOwn !== kept) {
    await keepOwn(at, of, isOwn);
  }

  return { isOwn };
}

// What reads the pull request of a workspace's branch as Paseo does, but for what it keeps on the
// workspace. Of several open from one branch, Paseo gives one, and then another: here the first one
// that the branch had, or that Paseo made the worktree from, stays the branch's until it's merged or closed.
// While Paseo can't ask the host for it, as once it's signed out, it's the one the branch had last. And
// whether it's the viewer's is known once that's been read of GitHub, though the plugin's server starts anew.
export function pullRequestsRead(inTurn: InTurn, isOwnRead: IsOwnRead): ReadPullRequest {
  // What GitHub last said of the one a workspace's branch had, beside the one given, and when.
  const last = new Map<string, { of: string; asked: number; came: PullRequest[] }>();

  async function cameLately(
    workspace: string,
    had: PullRequest,
    given: PullRequest,
  ): Promise<PullRequest[]> {
    const of = JSON.stringify([had, given]);
    const asked = Date.now();
    const said = last.get(workspace);

    if (said?.of === of && asked - said.asked < holds) {
      return said.came;
    }

    const came = await cameTo(had, given);

    last.set(workspace, { of, asked, came });

    return came;
  }

  // What the branch came to have, the one it has last, or nothing where it has none.
  async function cameOf(
    workspace: string,
    read: WorkspaceRead,
    kept: PullRequest | undefined,
  ): Promise<PullRequest[]> {
    const given = pullRequestOf(read);

    if (given === null) {
      return [];
    }

    const had = await hadBefore(given, kept, read.workspaceDirectory);

    return had === undefined ? [given] : cameLately(workspace, had, given);
  }

  return async ({ workspace }, { paseo }) => {
    const answer = await inTurn(workspace, async () => {
      const at = paseo.workspaces.ref(workspace);
      const read = (await at.refresh()) ?? {};
      const kept = pullsIn(read.metadata);
      const own = kept.filter(({ branch }) => branch === read.gitRuntime?.currentBranch);
      const had = own.at(-1);
      const isKept = isUnasked(read) && had !== undefined;
      const came = isKept ? [had] : await cameOf(workspace, read, had);

      const pulls =
        came.length === 0 ? kept.filter((each) => !own.includes(each)) : comingToHave(kept, came);

      if (!isDeepStrictEqual(pulls, kept)) {
        await at.setMetadata(keepingPulls(pulls));
      }

      const now = came.at(-1) ?? null;

      return {
        read: Boolean(read.gitRuntime && read.githubRuntime),
        pullRequest: now,
        isKept,
        before: pulls.filter((each) => each !== now),
        ...(now ? await ownOf(at, read, now, isOwnRead) : await neededFor(read)),
      };
    });

    return answer;
  };
}

// The branches here with the name of the pull request's base, by their full names, the likeliest
// first. Those known to be it, as last fetched, are of the remotes whose URLs name the repository the
// pull request is in, on the host it's on: by the name its own URL has for that, or `origin`'s, by
// which Paseo finds the pull request, as ssh can have another name for the host. A remote's URL is
// the one the config gives it, or the one its `insteadOf` writes for that, as either can be the one
// that names the repository: the first for one fetched through a proxy, the second for one whose URL
// is shortened. Then come its namesakes, which may not be it: those of the remotes whose URLs name
// the repository on another host, as a mirror's, or on the same one by another of ssh's names for
// it, `origin`'s, which is another repository's where that's a fork, but the same one where the URL
// goes by another name, as one from before it was renamed, and the local one, which can have been
// left where it was long ago.
export async function pullRequestBases(
  directory: string,
  { base, repository, host }: PullRequest,
): Promise<["pullRequest" | "namesake", string][]> {
  const [configured, fetched] = await Promise.all([
    remotesConfigured(directory),
    remotesFetched(directory),
  ]);

  const remotes = [...configured, ...fetched].map(({ remote, url }) => ({
    remote,
    at: repositoryAt(url),
  }));

  const origins = remotes.filter(({ remote }) => remote === "origin");
  const hosts = new Set([host, ...origins.map(({ at }) => at?.host)]);

  const named = remotes.flatMap(({ remote, at }) =>
    at?.name === repository.toLowerCase() ? [{ remote, isKnown: hosts.has(at.host) }] : [],
  );

  // Each once, though several of its URLs name the repository.
  const known = new Set(named.flatMap(({ remote, isKnown }) => (isKnown ? [remote] : [])));

  const elsewhere = new Set(named.flatMap(({ remote }) => (known.has(remote) ? [] : [remote])));

  return [
    ...[...known].map((remote): ["pullRequest", string] => [
      "pullRequest",
      `refs/remotes/${remote}/${base}`,
    ]),
    ...[...elsewhere, "origin"].map((remote): ["namesake", string] => [
      "namesake",
      `refs/remotes/${remote}/${base}`,
    ]),
    ["namesake", `refs/heads/${base}`],
  ];
}
