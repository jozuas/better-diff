import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { View } from "react-native";

import { pullApartRpc } from "../shared/pull-apart";
import type { PullRequest } from "../shared/pull-request";
import { lastReadRpc, pullThreadsRpc, resolveThreadRpc } from "../shared/pull-threads";
import { toastOptions } from "./posting-told";
import { apartQuery, PullApartContext } from "./pull-apart";
import { PullReadContext, pullRead } from "./pull-context";
import type { PullRead } from "./pull-context";
import { onGitHub, rereads, threadsQuery } from "./pull-queries";
import type { ThreadsKnown } from "./pull-queries";
import { resolveRefused } from "./pull-said";
import { resolving } from "./resolving";
import type { Resolving } from "./resolving";
import { saidPlain } from "./said-words";
import { isShown } from "./shown";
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
  // What's known of it.
  known: ThreadsKnown | undefined;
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

  const { data, dataUpdatedAt, refetch } = useQuery(
    threadsQuery(directory, asked, shows, askThreads, askLast),
  );

  const answered = useLatest(dataUpdatedAt);

  useEffect(() => {
    if (isKept && shows) {
      void refetch({ cancelRefetch: false });
    }
  }, [isKept, shows, refetch]);

  const onRefresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const onOpened = useCallback(() => {
    if (rereads(answered.current, Date.now())) {
      void refetch({ cancelRefetch: false });
    }
  }, [answered, refetch]);

  return { known: data, onRefresh, onOpened };
}

// The pull request's threads, where it's one of GitHub's, as that has them, read as the panel in it
// opens, and each minute while it shows, and not while Paseo hides its tab, and as what shows them opens,
// with those resolved since as they'll be read, and how far its branch there and HEAD are apart.
export function PullRequestRead({
  directory,
  pullRequest: asked,
  isKnown,
  isKept,
  children,
}: PullRequestReadProps): ReactElement {
  const [shows, setShows] = useState(false);

  const pullRequest = onGitHub(asked);
  const { known, onRefresh, onOpened } = useReading(directory, pullRequest, isKept, shows);

  const { resolve, subscribe, state } = useResolving(onRefresh);
  const resolved = useSyncExternalStore(subscribe, state);

  const read = useMemo(
    () =>
      pullRead(pullRequest, known, resolved, { isKnown, onRefresh, onOpened, onResolve: resolve }),
    [pullRequest, known, resolved, isKnown, onRefresh, onOpened, resolve],
  );

  const { data: apart } = useQuery(
    apartQuery(directory, known?.read?.threads, useRpc(pullApartRpc)),
  );

  return (
    <View
      style={{ flex: 1 }}
      onLayout={({ nativeEvent: { layout } }) => {
        setShows(isShown(layout));
      }}
    >
      <PullReadContext value={read}>
        <PullApartContext value={apart}>{children}</PullApartContext>
      </PullReadContext>
    </View>
  );
}
