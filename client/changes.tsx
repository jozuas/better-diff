import type { RpcOutput } from "@getpaseo/plugin";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useEffect, useMemo, useState } from "react";

import { changesRpc } from "../shared/changes";
import type { PullThread } from "../shared/pull-threads";
import type { Addressee } from "../shared/review";
import { agentServer } from "./agent-server";
import { agentsNowQueries } from "./agents-now";
import { Announcing } from "./announcements";
import { BoxFocusContext, boxFocus } from "./box-focus";
import { ChangesView } from "./changes-panel";
import type { ChangesProps } from "./changes-panel";
import { commentsHere } from "./comment-pulls";
import { agentsToRead, KeptHandedContext, withAgentsSince } from "./handed";
import { KeptPanel } from "./kept-panel";
import { basesGiven, longestWait } from "./landing";
import { changesOn, keptBy, lastReviewOf, lastReviewQuery, toldLast } from "./last-review";
import {
  LeftBehindContext,
  TypingToContext,
  leftBehind,
  nothingLeft,
  reviewHere,
} from "./left-behind";
import { PullReadContext } from "./pull-context";
import { PullRequestRead } from "./pull-read";
import { KeptRepliesContext } from "./replying";
import { isAwaited, reviewsMade } from "./review-starts";
import type { PullKnown } from "./review-starts";
import { ReadReviewed } from "./reviewed-read";
import { lastSince, LastSinceContext, SinceReadContext } from "./since-review";
import { WorkspaceBases } from "./workspace-bases";
import type { BasesState } from "./workspace-bases";
import type { ReviewKept, ReviewState } from "./workspace-review";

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

// Whether something has been read for longer than a tab waits for it.
function useLate(reading: boolean): boolean {
  const [isLate, setIsLate] = useState(false);

  useEffect(() => {
    const late = setTimeout(() => {
      setIsLate(reading);
    }, longestWait.toCompare);

    return () => {
      clearTimeout(late);
    };
  }, [reading]);

  return isLate;
}

// The review as the branch checked out has it, once that's listed, of what the workspace keeps: with the
// worktree last reviewed on it, once that's known, and what's sent kept by it, as is what's kept without a
// branch.
function useReviewOn(
  workspace: string,
  listed: string | null | undefined,
  kept: ReviewKept,
): ReviewState {
  const paseo = usePaseo();
  const { onChange } = kept;
  const branch = listed ?? null;
  const told = toldLast(kept.reviewed, listed);

  const asked = useQuery(
    lastReviewQuery(workspace, branch, told, async () => {
      const now = await paseo.workspaces.ref(workspace).refresh();

      return now;
    }),
  );

  const reviewed = lastReviewOf(told, asked);
  const change = useMemo(() => changesOn(branch, onChange), [branch, onChange]);

  useEffect(() => {
    const now = keptBy(kept.reviewed, branch);

    if (now !== undefined) {
      onChange(now);
    }
  }, [onChange, kept.reviewed, branch]);

  return useMemo(() => ({ ...kept, reviewed, onChange: change }), [kept, reviewed, change]);
}

// The panel's, with the review as the workspace keeps it.
interface KeptChangesProps extends Omit<ChangesProps, "review"> {
  review: ReviewKept;
}

interface ComparedChangesProps extends KeptChangesProps {
  changes: UseQueryResult<Listed>;
  bases: BasesState;
}

// The panel, by what the pull request of the branch checked out says of what's been reviewed, and of
// what to open.
function ComparedChanges({ tab, changes, bases, ...panel }: ComparedChangesProps): ReactElement {
  const { workspace, directory } = panel;
  const kept = useReviewOn(workspace, changes.data?.branch, panel.review);
  const pullRead = useContext(PullReadContext);
  const { read, failure } = pullRead;
  const replies = useContext(KeptRepliesContext);
  const [typingTo, setTypingTo] = useState<Addressee>();
  const { comments: pending } = kept;
  const comments = useMemo(() => commentsHere(pending, pullRead), [pending, pullRead]);

  const review = useMemo(
    () => ({ ...reviewHere(kept, pullRead, typingTo), comments, pending }),
    [kept, comments, pending, pullRead, typingTo],
  );

  const left = useMemo(
    () => (replies === undefined ? nothingLeft : leftBehind(replies, review, pullRead)),
    [replies, review, pullRead],
  );

  const asked = bases.given.pullRequest;
  const pull = useMemo<PullKnown>(() => ({ asked, read, failure }), [asked, read, failure]);
  const isLate = useLate(isAwaited(pull));
  const awaited = { ...pull, isOwn: bases.isPullRequestOwn, isLate };
  const box = useMemo(() => boxFocus(), []);
  const withAgents = useWithAgentsSince(workspace, read?.threads);

  const reviews = useMemo(
    () => reviewsMade(review.reviewed, pull, withAgents),
    [review.reviewed, pull, withAgents],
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
          <SinceReadContext value={sinceReview.read.data}>
            <BoxFocusContext value={box}>
              <KeptPanel
                tab={tab}
                directory={directory}
                changes={changes.data}
                sinceReview={sinceReview}
                given={basesGiven(bases.given, awaited)}
                onKeep={bases.onKeep}
                pull={awaited}
              >
                {(state) => (
                  <Announcing>
                    <LeftBehindContext value={left}>
                      <TypingToContext value={setTypingTo}>
                        <ChangesView
                          {...panel}
                          review={review}
                          changes={changes}
                          kept={state}
                          marked={marked}
                        />
                      </TypingToContext>
                    </LeftBehindContext>
                  </Announcing>
                )}
              </KeptPanel>
            </BoxFocusContext>
          </SinceReadContext>
        </LastSinceContext>
      )}
    </ReadReviewed>
  );
}

// The workspace's changed files, uncommitted and committed, and the diff of the one opened, as the
// tab kept what it shows and compares.
export function Changes(panel: KeptChangesProps): ReactElement {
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
    <WorkspaceBases workspace={workspace} directory={directory} branch={changes.data?.branch}>
      {(bases) => (
        <PullRequestRead
          directory={directory}
          pullRequest={bases.given.pullRequest}
          isKnown={bases.isPullRequestKnown}
          isKept={bases.isPullRequestKept}
          before={bases.pullRequestsBefore}
        >
          <ComparedChanges {...panel} changes={changes} bases={bases} />
        </PullRequestRead>
      )}
    </WorkspaceBases>
  );
}
