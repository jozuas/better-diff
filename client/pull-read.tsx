import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { View } from "react-native";

import { pullApartRpc } from "../shared/pull-apart";
import type { BranchAt } from "../shared/pull-apart";
import type { PullRequest } from "../shared/pull-request";
import { lastReadRpc, pullThreadsRpc, resolvedRpc, resolveThreadRpc } from "../shared/pull-threads";
import { apartAfter } from "./after-pull";
import { toastOptions } from "./posting-told";
import { apartOn, apartQuery, PullApartContext, UnfetchedContext, unfetchedOf } from "./pull-apart";
import { PullReadContext, pullRead, PullReadingContext } from "./pull-context";
import type { PullRead } from "./pull-context";
import { headOf, onGitHub, rereads, threadsQuery } from "./pull-queries";
import type { ThreadsKnown } from "./pull-queries";
import { resolveRefused } from "./pull-said";
import { readsPushed } from "./reads-pushed";
import { resolving } from "./resolving";
import type { Resolving } from "./resolving";
import { saidPlain } from "./said-words";
import { isShown } from "./shown";
import { Subscribed } from "./subscribed";
import { useLatest } from "./web";

interface PullRequestReadProps {
  // The worktree's.
  directory: string;
  // The pull request of the branch checked out, if it has one, once it's been asked for.
  pullRequest: PullRequest | null | undefined;
  // Whether that's known, rather than not yet read, or the last branch's.
  isKnown: boolean;
  // Whether it's the one Paseo last gave, as it can't ask for it now.
  isKept: boolean;
  // The others that the workspace's branches have had.
  before: readonly PullRequest[];
  // What shows it.
  children: ReactNode;
}

// What resolves the pull request's threads, and unresolves them, saying why where GitHub refuses,
// and reads them again once it's answered.
function useResolving(refresh: () => Promise<void>): Resolving {
  const toast = useToast();
  const ask = useRpc(resolveThreadRpc);
  const latest = useLatest({ toast, ask, refresh });

  return useMemo(
    () =>
      resolving({
        ask: async (request) => {
          const answer = await latest.current.ask(request);

          return answer;
        },
        onAnswered: () => {
          void latest.current.refresh();
        },
        onRefused: (request, failure) => {
          const said = saidPlain(resolveRefused(request, failure));

          latest.current.toast.show(said, toastOptions({ severity: "error", toast: said }));
        },
      }),
    [latest],
  );
}

interface Reading extends Pick<PullRead, "onRefresh" | "onOpened"> {
  // What's known of it, and whether it's being read.
  known: ThreadsKnown | undefined;
  isFetching: boolean;
  // Reads it again while the panel shows, and says which commit it's then at, if that's read.
  onMoved: () => Promise<string | undefined>;
}

// The pull request, read while the panel `shows`, and once Paseo can't ask for it, at once, so that why
// shows.
function useReading(
  directory: string,
  asked: PullRequest | undefined,
  isKept: boolean,
  shows: boolean,
): Reading {
  const askThreads = useRpc(pullThreadsRpc);
  const askLast = useRpc(lastReadRpc);

  const { data, dataUpdatedAt, isFetching, refetch } = useQuery(
    threadsQuery(directory, asked, shows, askThreads, askLast),
  );

  const answered = useLatest({ data, at: dataUpdatedAt });

  useEffect(() => {
    if (isKept && shows) {
      void refetch({ cancelRefetch: false });
    }
  }, [isKept, shows, refetch]);

  const onRefresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const onOpened = useCallback(async () => {
    const { data: known, at } = answered.current;

    const now = rereads(known, at, Date.now())
      ? await refetch({ cancelRefetch: false })
      : { data: known };

    return now.data?.failure;
  }, [answered, refetch]);

  const reads = asked !== undefined && shows;

  const onMoved = useCallback(async () => {
    const { data: known } = reads ? await refetch() : { data: undefined };

    return headOf(known);
  }, [reads, refetch]);

  return { known: data, isFetching, onRefresh, onOpened, onMoved };
}

// Reads the pull request again as its branch moves here, or is pushed, or it's merged, closed, opened again
// or into another branch, as Paseo has it.
function useReadsPushed(
  at: BranchAt | undefined,
  pullRequest: PullRequest | undefined,
  onMoved: Reading["onMoved"],
): void {
  const { state, base } = { ...pullRequest };
  const latest = useLatest(onMoved);

  const moves = useMemo(
    () =>
      readsPushed(async () => {
        const head = await latest.current();

        return head;
      }),
    [latest],
  );

  useEffect(() => {
    if (at !== undefined) {
      moves.told({ ...at, state, base });
    }
  }, [moves, at, state, base]);
  useEffect(() => moves.stop, [moves]);
}

// How far the pull request's branch, as that's read, and HEAD are apart, once it's known, while that says
// what to pull or push, and the commits here that's by, and whether it's being asked.
function useApart(
  directory: string,
  pullRequest: PullRequest | undefined,
  known: ThreadsKnown | undefined,
) {
  const read = known?.read?.threads;
  const { data, isFetching } = useQuery(apartQuery(directory, read, useRpc(pullApartRpc)));
  const { apart, at } = apartOn(pullRequest, data);

  return { apart: apartAfter(read, apart), at, isAsking: isFetching };
}

// The pull request's threads, where it's one of GitHub's, as that has them, read as the panel in it
// opens, and each minute while it shows, and not while Paseo hides its tab, and as what shows them opens,
// with those resolved since as they'll be read, and how far its branch there and HEAD are apart.
export function PullRequestRead({
  directory,
  pullRequest: asked,
  isKnown,
  isKept,
  before,
  children,
}: PullRequestReadProps): ReactElement {
  const [shows, setShows] = useState(false);

  const pullRequest = onGitHub(asked);

  const { known, isFetching, onRefresh, onOpened, onMoved } = useReading(
    directory,
    pullRequest,
    isKept,
    shows,
  );

  const { resolve, heard, subscribe, state } = useResolving(onRefresh);
  const resolved = useSyncExternalStore(subscribe, state);

  const read = useMemo(
    () =>
      pullRead(pullRequest, known, resolved, {
        isKnown,
        before,
        onRefresh,
        onOpened,
        onResolve: resolve,
      }),
    [pullRequest, known, resolved, isKnown, before, onRefresh, onOpened, resolve],
  );

  const { apart, at, isAsking } = useApart(directory, pullRequest, known);

  useReadsPushed(at, pullRequest, onMoved);

  return (
    <View
      style={{ flex: 1 }}
      onLayout={({ nativeEvent: { layout } }) => {
        setShows(isShown(layout));
      }}
    >
      <Subscribed contract={resolvedRpc} input={{}} onEvent={heard} />
      <PullReadContext value={read}>
        <PullReadingContext value={isFetching || isAsking}>
          <PullApartContext value={apart}>
            <UnfetchedContext value={unfetchedOf(apart, at, headOf(known))}>
              {children}
            </UnfetchedContext>
          </PullApartContext>
        </PullReadingContext>
      </PullReadContext>
    </View>
  );
}
