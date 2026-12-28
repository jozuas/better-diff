import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { isPullOf } from "../shared/pull-request";
import type { PullRequest, pullRequestRpc, Unasked } from "../shared/pull-request";

type Read = RpcOutput<typeof pullRequestRpc>;

// The query of a workspace's pull request, as TanStack Query takes it.
interface PullRequestQuery {
  queryKey: (string | null)[];
  queryFn: () => Promise<Read>;
  placeholderData: (previous: Read | undefined) => Read | undefined;
  refetchInterval: (query: { state: { data: Read | undefined } }) => number;
  retry: false;
}

// The query of the pull request of the workspace, whose worktree has the branch checked out, as
// Paseo has read it. Nothing tells of one opened, merged, or read at last, so it's asked for again
// every ten seconds, which reads only what Paseo has, and every second until Paseo has read the
// worktree, as it does within seconds of a client first showing it. While it's asked for once
// another branch is checked out, it's the last one's, which is no base of another branch.
export function pullRequestQuery(
  workspace: string,
  branch: string | null,
  read: (input: RpcInput<typeof pullRequestRpc>) => Promise<Read>,
): PullRequestQuery {
  return {
    queryKey: ["pull request", workspace, branch],
    queryFn: async () => {
      const found = await read({ workspace });

      return found;
    },
    placeholderData: (previous) => previous,
    refetchInterval: ({ state: { data } }) => (data?.read === false ? 1000 : 10_000),
    retry: false,
  };
}

// The query's result: what Paseo has read, once it's been asked for, or why it couldn't be, and whether
// it's what was read of the last branch.
interface PullRequestRead {
  data: Read | undefined;
  error: Error | null;
  isPlaceholderData: boolean;
}

function isOfAnother({ pullRequest }: Read, branch: string | null | undefined): boolean {
  return branch !== undefined && pullRequest !== null && !isPullOf(pullRequest, branch);
}

// What the query has, for the branch checked out, by its full name, once that's listed: while the pull
// request is another branch's, Paseo has yet to read the worktree since this one was checked out.
export function readOn(
  { data, error, isPlaceholderData }: PullRequestRead,
  branch: string | null | undefined,
): PullRequestRead {
  const read =
    data && isOfAnother(data, branch)
      ? { read: false, pullRequest: null, isKept: false, before: data.before }
      : data;

  return { data: read, error, isPlaceholderData };
}

// The workspace's pull request, as the query has it: undefined until it's been asked for, and none
// where it can't be read, as where there is none.
export function pullRequestAsked({
  data,
  error,
}: {
  data: Read | undefined;
  error: Error | null;
}): PullRequest | null | undefined {
  return data === undefined && error === null ? undefined : (data?.pullRequest ?? null);
}

// Whether it's known which pull request the branch checked out has, or that it has none: not until Paseo
// has read the worktree, nor while what's known is the last branch's.
export function isPullRequestKnown({
  data,
  isPlaceholderData,
}: {
  data: Read | undefined;
  isPlaceholderData: boolean;
}): boolean {
  return data?.read === true && !isPlaceholderData;
}

// Whether it's the one the branch had when Paseo could last ask for it, as it can't now.
export function isPullRequestKept({ data }: { data: Read | undefined }): boolean {
  return data?.isKept === true;
}

const none: readonly PullRequest[] = [];

// The others that the workspace's branches have had, as they were last known.
export function pullRequestsBefore({ data }: { data: Read | undefined }): readonly PullRequest[] {
  return data?.before ?? none;
}

// What it takes for Paseo to say which it is, where it has none to give, as it can't ask GitHub.
export function unaskedIn({ data }: { data: Read | undefined }): Unasked | undefined {
  return data?.unasked;
}

// Whether it's the viewer's, as it was last read of GitHub, before this client has read it: undefined
// where it never was.
export function isPullRequestOwn({ data }: { data: Read | undefined }): boolean | undefined {
  return data?.isOwn;
}
