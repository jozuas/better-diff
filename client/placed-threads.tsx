import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useContext, useLayoutEffect, useMemo, useState } from "react";

import { branchReviewRpc } from "../shared/branch-review";
import type { PullRequest } from "../shared/pull-request";
import { threadPlacesRpc, threadsBetweenRpc } from "../shared/pull-threads";
import type { PullThread, ThreadPlace } from "../shared/pull-threads";
import type { ReviewChange } from "../shared/review";
import { Announced } from "./announced";
import { branchQuery } from "./branch-query";
import { reviewBaseOf } from "./branch-review";
import { betweenReviews } from "./committed-files";
import type { GivenBases } from "./comparison";
import { KeyboardFocusContext } from "./focus";
import type { CommentKey } from "./focus-into";
import { useTakenPlace } from "./focus-return";
import type { OpenFile } from "./groups";
import { KeptHandedContext, versionsSent } from "./handed";
import { KeyHintsContext } from "./hint-store";
import { useVisits } from "./marked";
import { PullReadContext, PullReadingContext, PullThreadsContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { inCommitsQuery, placesQuery } from "./pull-queries";
import {
  foldedOf,
  hasChanged,
  listedThreads,
  threadKey,
  threadsOnFiles,
  threadsOnLines,
  visitableThreads,
} from "./pull-threads";
import type { InCommits, ListedThread } from "./pull-threads";
import { KeptRepliesContext, repliedTo } from "./replying";
import type { Replying } from "./replying";
import { visitsOf } from "./review-keys";
import type { ReviewKeys } from "./review-keys";
import type { Opens } from "./review-list";
import { SinceReadContext } from "./since-review";
import { resolvingSaid } from "./thread-listing";
import { lastOf } from "./thread-turns";
import { revealer } from "./visiting";
import type { Revealing } from "./visiting";
import { useLatest } from "./web";

interface PlacedThreadsProps {
  // The worktree's.
  directory: string;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  // The files each group lists, as a thread pressed opens one, once they're listed, and what opens
  // one of them.
  listed: Opens | undefined;
  onOpen: (file: OpenFile) => void;
  // What keys anywhere in the panel move through the threads with.
  keys: Pick<ReviewKeys, "addThreadSteps">;
  // Changes the review, which keeps which threads the viewer has resolved.
  onChange: (...changes: ReviewChange[]) => void;
  // The reply being written, if one is.
  replying: Replying | undefined;
  // The sidebar and the diffs they show in, and the review.
  children: (threads: PullThreads) => ReactNode;
}

// What changes what shows of the threads.
type Changes = Pick<PullThreads, "onFold" | "onUnfold" | "onResolve" | "onShow" | "onReach">;

// Where each of the pull request's threads is here, by its ID, once it's known, following its lines as
// the files change, by git, in the versions the review numbers lines in, and whether it's being asked.
function usePlaces({
  directory,
  hideWhitespace,
  given,
}: Pick<PlacedThreadsProps, "directory" | "hideWhitespace" | "given">) {
  const { read } = useContext(PullReadContext);
  const { threads: sent } = useContext(KeptHandedContext);
  const readBranch = useRpc(branchReviewRpc);
  const askPlaces = useRpc(threadPlacesRpc);

  const { data: branch } = useQuery({
    ...branchQuery({ directory, hideWhitespace, ...given }, [], readBranch),
    enabled: read !== undefined,
  });

  const versions = useMemo(() => versionsSent(read, sent), [read, sent]);

  const by = { reviewBase: reviewBaseOf(branch), hideWhitespace, versions };

  const { data, isFetching: isPlacing } = useQuery(placesQuery(directory, read, by, askPlaces));

  return { places: useMemo(() => new Map(data), [data]), isPlacing };
}

// Where the diffs of the commits selected in Commits have each of the threads, once it's known, while
// any commits are.
function useInCommits({
  directory,
  hideWhitespace,
  listed,
}: Pick<PlacedThreadsProps, "directory" | "hideWhitespace" | "listed">): InCommits | undefined {
  const { read } = useContext(PullReadContext);
  const ask = useRpc(threadsBetweenRpc);

  const { data } = useQuery(inCommitsQuery(directory, read, listed?.now, hideWhitespace, ask));

  return data ?? undefined;
}

// Where the diffs of what's changed since the last review have each of the threads, once it's known,
// while one of those has changed here, which they may show.
function useInSince(
  { directory, hideWhitespace }: Pick<PlacedThreadsProps, "directory" | "hideWhitespace">,
  places: ReadonlyMap<string, ThreadPlace>,
): InCommits | undefined {
  const { read } = useContext(PullReadContext);
  const since = useContext(SinceReadContext);
  const ask = useRpc(threadsBetweenRpc);
  const between = hasChanged(places) ? betweenReviews(since) : undefined;
  const { data } = useQuery(inCommitsQuery(directory, read, { between }, hideWhitespace, ask));

  return data ?? undefined;
}

interface PlacingProps {
  isPlacing: boolean;
  children: ReactNode;
}

// Has what's in it know that where the threads are here is being asked, as that the pull request is read.
function Placing({ isPlacing, children }: PlacingProps): ReactElement {
  const isReading = useContext(PullReadingContext);

  return <PullReadingContext value={isReading || isPlacing}>{children}</PullReadingContext>;
}

// The pull request's threads where they are here, for the diffs in it to show under their lines, and
// the sidebar to list. A resolved one is folded until it's unfolded, but while a reply is pending to
// it, or being written, and has the unchanged lines it's on show only then, or once the sidebar's shown it there, or it's
// been resolved here, so that it can be unresolved.
export function PlacedThreads({ children, ...props }: PlacedThreadsProps): ReactElement {
  const { keys, listed: opens, onOpen, onChange, replying } = props;
  const { pullRequest, read, onResolve } = useContext(PullReadContext);
  const focus = useContext(KeyboardFocusContext);
  const { places, isPlacing } = usePlaces(props);
  const commits = useInCommits(props);
  const since = useInSince(props, places);
  const kept = useContext(KeptRepliesContext);
  const page = read?.url;
  const replied = useMemo(() => repliedTo(kept, page, replying), [kept, page, replying]);
  const [folds, setFolds] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [announced, setAnnounced] = useState("");
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [revealing, setRevealing] = useState<Revealing>();
  const threads = read?.threads;

  const listed = useMemo(
    () => listedThreads(threads ?? [], places, opens, { commits, since }),
    [threads, places, opens, commits, since],
  );

  const latest = useLatest({ onOpen, onChange, pullRequest, onResolve, listed });
  const visits = useVisits({ listed: visitableThreads(listed), onOpen });

  const reveal = useMemo(() => revealer(focus, setRevealing), [focus]);

  const onGone = useTakenPlace(listed);
  const hints = useContext(KeyHintsContext);
  const { any, others } = visitsOf(visitableThreads(listed));

  useLayoutEffect(() => keys.addThreadSteps(visits.onStep), [keys, visits]);
  useLayoutEffect(() => {
    hints.having({ threads: any, otherThreads: others });
  }, [hints, any, others]);

  const changes = useMemo<Changes>(() => {
    function onFold(thread: string, isFolded: boolean): void {
      setFolds((now) => new Map([...now, [thread, isFolded]]));
    }

    function hold(thread: string): void {
      setHeld((now) => new Set([...now, thread]));
    }

    function show({ thread, file }: ListedThread, reply: CommentKey, focuses: boolean): void {
      if (file !== undefined) {
        hold(thread.id);

        // One that isn't resolved yet folds once it is.
        if (thread.isResolved) {
          onFold(thread.id, false);
        }

        reveal(reply, file, latest.current.onOpen, focuses);
      }
    }

    // Has GitHub resolve the thread, or unresolve it, and once it has, has that read out. Why it hasn't
    // is, as a toast says it.
    async function resolve(thread: PullThread, pull: PullRequest): Promise<void> {
      const { id, isResolved } = thread;

      const failure = await latest.current.onResolve({
        pullRequest: pull,
        thread: id,
        isResolved: !isResolved,
      });

      if (failure === null) {
        setAnnounced(resolvingSaid(thread, latest.current.listed));
      }
    }

    return {
      onFold,
      onUnfold: (ids) => {
        setUnfolded((now) => new Set([...now, ...ids]));
      },
      onResolve: (thread) => {
        const { id } = thread;
        const of = latest.current.pullRequest;

        if (of !== undefined) {
          if (!thread.isResolved) {
            latest.current.onChange({ kind: "seen", thread: { thread: id, last: lastOf(thread) } });
          }

          hold(id);
          setFolds((now) => new Map([...now].filter(([each]) => each !== id)));
          void resolve(thread, of);
        }
      },
      onShow: (each, reply = threadKey(each.thread)) => {
        show(each, reply, true);
      },
      onReach: (each, reply = threadKey(each.thread)) => {
        show(each, reply, false);
      },
    };
  }, [reveal, latest]);

  const shown = useMemo<PullThreads>(
    () => ({
      ...visits,
      ...changes,
      listed,
      onLines: threadsOnLines(listed, new Set([...held, ...replied])),
      onFiles: threadsOnFiles(listed),
      folded: foldedOf(listed, folds, replied),
      unfolded,
      onGone,
      revealing,
    }),
    [visits, changes, listed, held, replied, folds, unfolded, onGone, revealing],
  );

  return (
    <PullThreadsContext value={shown}>
      <Announced>{announced}</Announced>
      <Placing isPlacing={isPlacing}>{children(shown)}</Placing>
    </PullThreadsContext>
  );
}
