import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { keepPreviousData, skipToken } from "@tanstack/react-query";
import type { QueryClient, SkipToken } from "@tanstack/react-query";

import type { GitHubFailure } from "../shared/github";
import type {
  Came,
  CommentPlace,
  commentPlacesRpc,
  PostedTo,
  settlePostingRpc,
} from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import { commentAfter } from "./after-pull";
import type { MergeBase, ReviewComment } from "./comments";
import type { CommentPlaces } from "./posting";
import { numberedOf } from "./refresh";

type Places = [number, CommentPlace][] | null;

type AskPlaces = (
  input: RpcInput<typeof commentPlacesRpc>,
) => Promise<RpcOutput<typeof commentPlacesRpc>>;

// What starts the keys of the queries of where a directory's comments go on its pull request.
export function commentPlacesOf(directory: string): string[] {
  return [...numberedOf(directory), "comment places"];
}

// The query of where the comments go, as TanStack Query takes it.
interface CommentPlacesQuery {
  queryKey: (string | boolean)[];
  queryFn: (() => Promise<Places>) | SkipToken;
  staleTime: number;
  retry: false;
  placeholderData: typeof keepPreviousData;
}

// The query of where each of the comments goes on the pull request, as its threads were read with it,
// asked of git alone, again as the worktree or its commits change, and once a comment's another, or
// a commit that couldn't be fetched may be here, once it's known where the branch left the base the
// review has it against, if it did. It's asked though there's no comment, as it says whether the pull
// request's commits are here, without which nothing's posted. Until it's answered, they go where they
// did, and until the pull request's read, nowhere.
export function commentPlacesQuery(
  directory: string,
  read: Pick<ThreadsRead, "head" | "base" | "unfetched" | "state"> | undefined,
  reviewBase: MergeBase | null | undefined,
  hideWhitespace: boolean,
  comments: readonly ReviewComment[],
  ask: AskPlaces,
): CommentPlacesQuery {
  const state = read?.state;

  const asked =
    read === undefined || reviewBase === undefined
      ? undefined
      : { head: read.head, base: read.base, reviewBase, comments };

  return {
    queryKey: [
      ...commentPlacesOf(directory),
      hideWhitespace,
      JSON.stringify([asked, read?.unfetched, state]),
    ],
    queryFn:
      asked === undefined
        ? skipToken
        : async () => {
            const { places } = await ask({ directory, hideWhitespace, ...asked });

            return places?.map(([id, place]) => [id, commentAfter(state, place)]) ?? null;
          },
    staleTime: Infinity,
    retry: false,
    placeholderData: keepPreviousData,
  };
}

type AskSettled = (
  input: RpcInput<typeof settlePostingRpc>,
) => Promise<RpcOutput<typeof settlePostingRpc>>;

type Unsettled = Extract<RpcOutput<typeof settlePostingRpc>, { isSettled: false }>;

// How many milliseconds apart it's asked for again whether posting is settled, while it isn't, and after
// how many, once it's known which attempt is being made, that one's asked about, which is answered once
// it's over.
const askedEvery = 15_000;
const askedSoon = 1000;

// Whether what posting reviews left where it stopped in between is settled, and if not, the attempt to ask
// about next, by its ID, if it's known, and what it waits for.
export type Settling = Unsettled | { isSettled: true; attempt: null };

// The query of that, as TanStack Query takes it.
interface SettledQuery {
  queryKey: (string | number | null)[];
  queryFn: (context: { client: QueryClient }) => Promise<Settling>;
  enabled: boolean;
  staleTime: number;
  refetchInterval: (query: { state: { data: Settling | undefined } }) => number | false;
  retry: false;
}

const nothingLeft: Settling = { isSettled: true, attempt: null };

// The query of whether what posting reviews of the workspace to its pull request left where it
// stopped in between is settled, which asking settles where it can be, asked as the panel `shows`,
// and again while it isn't, or couldn't be asked. Once it is, having not been, or where nobody's been told
// what came of one, it says what did, as far as that's known, the pull request that was to, and which
// attempt that is, if there's one: what's pending may have been posted after all.
export function settledQuery(
  workspace: string,
  pullRequest: PullRequest | undefined,
  shows: boolean,
  ask: AskSettled,
  onSettled: (came: Came | null, pullRequest: PostedTo, attempt: string | null) => void,
): SettledQuery {
  const queryKey = [
    "review settled",
    workspace,
    pullRequest?.host ?? null,
    pullRequest?.repository ?? null,
    pullRequest?.number ?? null,
  ];

  return {
    queryKey,
    queryFn: async ({ client }) => {
      if (pullRequest === undefined) {
        return nothingLeft;
      }

      const before = client.getQueryData<Settling>(queryKey) ?? nothingLeft;
      const answer = await ask({ workspace, pullRequest, attempt: before.attempt });

      if (!answer.isSettled) {
        return answer;
      }

      if (!before.isSettled || answer.came !== null) {
        onSettled(answer.came, answer.pullRequest ?? pullRequest, answer.attempt ?? null);
      }

      return nothingLeft;
    },
    enabled: shows && pullRequest !== undefined,
    staleTime: 0,
    refetchInterval: ({ state: { data } }) => {
      if (data?.isSettled === true) {
        return false;
      }

      return data?.why?.kind === "posting" ? askedSoon : askedEvery;
    },
    retry: false,
  };
}

// Whether that's settled, as the query has it: not, while a review's being posted, whoever asked to, or
// it's being found out what came of a try, or where it couldn't be asked, and `asking` until it has been.
type Settled = "settled" | "posting" | "checking" | "unasked" | "asking";

// The same, and why GitHub can't be asked what came of a try, where it can't.
export interface SettledNow {
  settled: Settled;
  unchecked: GitHubFailure | undefined;
}

function settledOf({ data, error }: { data: Settling | undefined; error: Error | null }): Settled {
  if (data === undefined) {
    return error === null ? "asking" : "unasked";
  }

  if (data.isSettled) {
    return "settled";
  }

  return data.why?.kind === "posting" ? "posting" : "checking";
}

export function settledAsked(asked: {
  data: Settling | undefined;
  error: Error | null;
}): SettledNow {
  const { data } = asked;
  const why = data?.isSettled === false ? data.why : undefined;

  return { settled: settledOf(asked), unchecked: why?.kind === "posting" ? undefined : why };
}

// Where the comments go, as the review shows it, which is where they went until it's answered, what
// they can be posted by, once it's of the comments as they are, and why it couldn't be read, if it
// couldn't.
interface PlacesRead {
  shown: ReadonlyMap<number, CommentPlace> | undefined;
  places: CommentPlaces | undefined;
  unplaced: string | undefined;
}

export function placesRead({
  data,
  error,
  isPlaceholderData,
}: {
  data: Places | undefined;
  error: Error | null;
  isPlaceholderData: boolean;
}): PlacesRead {
  const known = data ? new Map(data) : data;

  return {
    shown: known ?? undefined,
    places: isPlaceholderData ? undefined : known,
    unplaced: error?.message,
  };
}
