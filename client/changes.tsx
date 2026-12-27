import type { RpcOutput } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useMemo } from "react";

import { changesRpc } from "../shared/changes";
import type { PullThread } from "../shared/pull-threads";
import { agentServer } from "./agent-server";
import { agentsNowQueries } from "./agents-now";
import { ChangesView } from "./changes-panel";
import type { ChangesProps } from "./changes-panel";
import { agentsToRead, KeptHandedContext, withAgentsSince } from "./handed";
import { KeptPanel } from "./kept-panel";
import { PullReadContext } from "./pull-context";
import { PullRequestRead } from "./pull-read";
import { reviewsMade } from "./review-starts";
import { ReadReviewed } from "./reviewed-read";
import { lastSince, LastSinceContext } from "./since-review";
import { WorkspaceBases } from "./workspace-bases";
import type { BasesState } from "./workspace-bases";

type Listed = RpcOutput<typeof changesRpc>;

const noThreads: readonly PullThread[] = [];

// When the first of the pull request's threads that an agent of the workspace still has was sent, if
// any has some, as far as what shows the threads has read of the agents.
function useWithAgentsSince(workspace: string, threads = noThreads): number | undefined {
  const paseo = usePaseo();
  const { threads: kept } = useContext(KeptHandedContext);
  const server = useMemo(() => agentServer(paseo, workspace), [paseo, workspace]);

  const toRead = useMemo(
    () =>
      agentsToRead(
        threads.map((thread) => ({ thread })),
        kept,
      ),
    [threads, kept],
  );

  const agents = useQueries(
    useMemo(() => agentsNowQueries(server, toRead, false), [server, toRead]),
  );

  return withAgentsSince(threads, kept, agents);
}

interface ComparedChangesProps extends ChangesProps {
  changes: UseQueryResult<Listed>;
  bases: BasesState;
}

// The panel, by what the pull request of the branch checked out says of what's been reviewed.
function ComparedChanges({ tab, changes, bases, ...panel }: ComparedChangesProps): ReactElement {
  const { workspace, directory, review } = panel;
  const { read, failure } = useContext(PullReadContext);
  const asked = bases.given.pullRequest;
  const withAgents = useWithAgentsSince(workspace, read?.threads);

  const reviews = useMemo(
    () => reviewsMade(review.reviewed, { asked, read, failure }, withAgents),
    [review.reviewed, asked, read, failure, withAgents],
  );

  return (
    <ReadReviewed
      directory={directory}
      reviews={reviews}
      marks={review.marks}
      listed={changes.data !== undefined}
    >
      {(sinceReview, marked) => (
        <LastSinceContext value={lastSince(reviews, sinceReview.read)}>
          <KeptPanel
            tab={tab}
            directory={directory}
            changes={changes.data}
            sinceReview={sinceReview}
            bases={bases}
          >
            {(kept) => <ChangesView {...panel} changes={changes} kept={kept} marked={marked} />}
          </KeptPanel>
        </LastSinceContext>
      )}
    </ReadReviewed>
  );
}

// The workspace's changed files, uncommitted and committed, and the diff of the one opened, as the
// tab kept what it shows and compares.
export function Changes(panel: ChangesProps): ReactElement {
  const listChanges = useRpc(changesRpc);
  const { workspace, directory } = panel;

  const changes = useQuery({
    queryKey: [directory, "changes"],
    queryFn: async () => {
      const listed = await listChanges({ directory });

      return listed;
    },
  });

  return (
    <WorkspaceBases workspace={workspace} directory={directory}>
      {(bases) => (
        <PullRequestRead
          directory={directory}
          pullRequest={bases.given.pullRequest}
          isKnown={bases.isPullRequestKnown}
        >
          <ComparedChanges {...panel} changes={changes} bases={bases} />
        </PullRequestRead>
      )}
    </WorkspaceBases>
  );
}
