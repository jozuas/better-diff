import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { keepPreviousData } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import type {
  LastRead,
  lastReadRpc,
  pullThreadsRpc,
  ThreadPlace,
  threadPlacesRpc,
  threadsBetweenRpc,
  ThreadsRead,
} from "../shared/pull-threads";
import { threadAfter } from "./after-pull";
import type { MergeBase } from "./comments";
import { answered } from "./github-answer";
import type { InCommits } from "./pull-threads";
import { commitsOf, numberedOf } from "./refresh";
import type { OpensNow } from "./review-list";

type AskThreads = (
  input: RpcInput<typeof pullThreadsRpc>,
) => Promise<RpcOutput<typeof pullThreadsRpc>>;

type AskLast = (input: RpcInput<typeof lastReadRpc>) => Promise<RpcOutput<typeof lastReadRpc>>;

type AskPlaces = (
  input: RpcInput<typeof threadPlacesRpc>,
) => Promise<RpcOutput<typeof threadPlacesRpc>>;

type AskBetween = (
  input: RpcInput<typeof threadsBetweenRpc>,
) => Promise<RpcOutput<typeof threadsBetweenRpc>>;

// A pull request's threads as last read, if they have been, and why they couldn't be read the last time
// they were asked for, if they couldn't.
export interface ThreadsKnown {
  read: LastRead | undefined;
  failure: GitHubFailure | undefined;
}

// The commit its branch was at on GitHub then, if it's been read.
export function headOf(known: ThreadsKnown | undefined): string | undefined {
  return known?.read?.threads.head;
}

// The branch's pull request, once it's been asked for, where it has one of GitHub's: nothing of the
// review of one shows for another host's, as GitLab's.
export function onGitHub(pullRequest: PullRequest | null | undefined): PullRequest | undefined {
  return pullRequest?.isGitHub === true ? pullRequest : undefined;
}

// How many milliseconds apart GitHub is asked for the threads while the panel shows.
const askedEvery = 60_000;

// How many milliseconds after they were read they're read again as what shows them opens.
const freshFor = 5000;

// Whether threads read then, in milliseconds since 1970, or none yet, at 0, are read again as what shows
// them opens: not until they're first read, as they're being read already, and at once where they couldn't
// be, as that may have been seen to since.
export function rereads(known: ThreadsKnown | undefined, readAt: number, now: number): boolean {
  return readAt > 0 && (known?.failure !== undefined || now - readAt >= freshFor);
}

// What starts the keys of the queries of pull requests' threads.
export const threadsKey = "pull request threads";

// The query of a pull request's threads, as TanStack Query takes it.
interface ThreadsQuery {
  queryKey: (string | number | null)[];
  queryFn: (context: { client: QueryClient }) => Promise<ThreadsKnown>;
  enabled: boolean;
  refetchInterval: number;
  retry: false;
}

// The query of the threads of the pull request of the branch checked out in the directory, as GitHub
// has them, if it has one, asked for once the panel `shows`, and each minute while it does, and none
// of what's read again as the worktree changes, or its commits. Where they can't be read, those read
// before stay, by this client, or else by any, as before the page was reloaded, with why.
export function threadsQuery(
  directory: string,
  pullRequest: PullRequest | undefined,
  shows: boolean,
  ask: AskThreads,
  askLast: AskLast,
): ThreadsQuery {
  const queryKey = [
    threadsKey,
    directory,
    pullRequest?.host ?? null,
    pullRequest?.repository ?? null,
    pullRequest?.number ?? null,
  ];

  return {
    queryKey,
    queryFn: async ({ client }) => {
      if (pullRequest === undefined) {
        return { read: undefined, failure: undefined };
      }

      const asked = Date.now();

      const answer = await answered(async () => {
        const given = await ask({ directory, pullRequest });

        return given;
      });

      if (answer.kind === "read") {
        return { read: { threads: answer, asked }, failure: undefined };
      }

      const known = client.getQueryData<ThreadsKnown>(queryKey)?.read;

      if (known !== undefined) {
        return { read: known, failure: answer };
      }

      let read: ThreadsKnown["read"];

      await answered(async () => {
        const { last } = await askLast({ directory, pullRequest });

        read = last ?? undefined;
      });

      return { read, failure: answer };
    },
    enabled: shows && pullRequest !== undefined,
    refetchInterval: askedEvery,
    retry: false,
  };
}

// Where each of the threads is here, by its ID.
type Places = [string, ThreadPlace][];

// The query of where the threads are here, as TanStack Query takes it.
interface PlacesQuery {
  queryKey: (string | boolean)[];
  queryFn: () => Promise<Places>;
  enabled: boolean;
  staleTime: number;
  placeholderData: typeof keepPreviousData;
}

// What the threads are placed by, besides the pull request: where the branch left the base the review has
// it against, or null where it didn't, once that's known, whether whitespace changes are hidden, and
// the versions the files of those sent to agents were then.
interface PlacedBy {
  reviewBase: MergeBase | null | undefined;
  hideWhitespace: boolean;
  versions: ReadonlyMap<string, string>;
}

// The query of where the threads read are here, in the directory's worktree and its commits, asked of
// git alone, again as either changes, and once a thread is another, or a commit that couldn't be
// fetched may be here, once it's known where the branch left the base the review has it against, if
// it did, and how the files of those with the versions, by the threads' IDs, have changed since. Until
// it's answered, they're where they were.
export function placesQuery(
  directory: string,
  read: ThreadsRead | undefined,
  { reviewBase, hideWhitespace, versions }: PlacedBy,
  ask: AskPlaces,
): PlacesQuery {
  const state = read?.state;

  const asked =
    read === undefined || read.threads.length === 0 || reviewBase === undefined
      ? undefined
      : {
          head: read.head,
          base: read.base,
          threads: read.threads.map(({ id, position }) => {
            const version = versions.get(id);

            return version === undefined ? { id, position } : { id, position, version };
          }),
          reviewBase,
        };

  return {
    queryKey: [
      ...numberedOf(directory),
      "thread places",
      hideWhitespace,
      JSON.stringify([asked, read?.unfetched, state]),
    ],
    queryFn: async () => {
      if (asked === undefined) {
        return [];
      }

      const { places } = await ask({ directory, hideWhitespace, ...asked });

      return places.map(([id, place]) => [id, threadAfter(state, place)]);
    },
    enabled: asked !== undefined,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  };
}

// The query of where the diffs of commits selected have the threads.
interface InCommitsQuery {
  queryKey: (string | boolean)[];
  queryFn: () => Promise<InCommits | null>;
  enabled: boolean;
  staleTime: number;
}

// The query of which of the threads read are on lines of the diffs of the commits selected, in the
// directory's repository, by what those go between, asked of git alone, while any are selected, and
// again once a thread is another, or a commit that couldn't be fetched may be here.
export function inCommitsQuery(
  directory: string,
  read: ThreadsRead | undefined,
  now: Pick<OpensNow, "between"> | undefined,
  hideWhitespace: boolean,
  ask: AskBetween,
): InCommitsQuery {
  const between = now?.between;

  const asked =
    read === undefined || read.threads.length === 0 || between === undefined
      ? undefined
      : {
          between,
          head: read.head,
          base: read.base,
          threads: read.threads.map(({ id, position }) => ({ id, position })),
        };

  return {
    queryKey: [
      ...commitsOf(directory),
      "threads in commits",
      hideWhitespace,
      JSON.stringify([asked, read?.unfetched]),
    ],
    queryFn: async () => {
      if (asked === undefined) {
        return null;
      }

      const { between: shown, ...given } = asked;
      const { places } = await ask({ directory, hideWhitespace, ...given, ...shown });

      return { between: shown, places: new Map(places) };
    },
    enabled: asked !== undefined,
    staleTime: Infinity,
  };
}
