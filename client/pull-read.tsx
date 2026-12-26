import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useMemo, useState } from "react";
import { View } from "react-native";

import type { PullRequest } from "../shared/pull-request";
import { pullThreadsRpc } from "../shared/pull-threads";
import { PullReadContext } from "./pull-context";
import { threadsQuery } from "./pull-queries";
import { isShown } from "./shown";

interface PullRequestReadProps {
  // The worktree's.
  directory: string;
  // The pull request of the branch checked out, if it has one, once it's been asked for.
  pullRequest: PullRequest | null | undefined;
  // What shows it.
  children: ReactNode;
}

// The pull request's threads, as GitHub has them, read as the panel in it opens, and each minute
// while it shows, and not while Paseo hides its tab.
export function PullRequestRead({
  directory,
  pullRequest: asked,
  children,
}: PullRequestReadProps): ReactElement {
  const pullRequest = asked ?? undefined;
  const askThreads = useRpc(pullThreadsRpc);
  const [shows, setShows] = useState(false);
  const { data, refetch } = useQuery(threadsQuery(directory, pullRequest, shows, askThreads));

  const read = useMemo(
    () => ({
      pullRequest,
      read: data?.read,
      failure: data?.failure,
      onRefresh: async () => {
        await refetch();
      },
    }),
    [pullRequest, data, refetch],
  );

  return (
    <View
      style={{ flex: 1 }}
      onLayout={({ nativeEvent: { layout } }) => {
        setShows(isShown(layout));
      }}
    >
      <PullReadContext value={read}>{children}</PullReadContext>
    </View>
  );
}
