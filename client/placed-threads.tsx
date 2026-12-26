import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useContext, useLayoutEffect, useMemo, useState } from "react";

import { branchReviewRpc } from "../shared/branch-review";
import { threadPlacesRpc } from "../shared/pull-threads";
import { branchQuery } from "./branch-query";
import type { GivenBases } from "./comparison";
import { KeyboardFocusContext } from "./focus";
import type { OpenFile } from "./groups";
import { KeyHintsContext } from "./hint-store";
import { PullReadContext, PullThreadsContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { placesQuery } from "./pull-queries";
import {
  hasVisits,
  listedThreads,
  threadKey,
  threadsOnLines,
  visitableThreads,
  withThread,
} from "./pull-threads";
import type { ReviewKeys } from "./review-keys";
import type { Opens } from "./review-list";
import { revealer, visiting } from "./visiting";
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
  // The diffs they show in, and the review.
  children: (threads: PullThreads) => ReactNode;
}

const none: ReadonlySet<string> = new Set();

// Where each of the pull request's threads is here, by its ID, once it's known, following its lines as
// the files change, by git, in the versions the review numbers lines in.
function usePlaces({
  directory,
  hideWhitespace,
  given,
}: Pick<PlacedThreadsProps, "directory" | "hideWhitespace" | "given">) {
  const { read } = useContext(PullReadContext);
  const readBranch = useRpc(branchReviewRpc);
  const askPlaces = useRpc(threadPlacesRpc);

  const { data: branch } = useQuery({
    ...branchQuery({ directory, hideWhitespace, ...given }, [], readBranch),
    enabled: read !== undefined,
  });

  const { data: places } = useQuery(
    placesQuery(
      directory,
      read,
      branch === null ? null : branch?.mergeBase,
      hideWhitespace,
      askPlaces,
    ),
  );

  return useMemo(() => new Map(places), [places]);
}

// The pull request's threads where they are here, for the diffs in it to show under their lines, and
// the review to list. A resolved one is folded until it's unfolded, and has the unchanged lines it's
// on show only once the review's shown it there.
export function PlacedThreads({ children, ...props }: PlacedThreadsProps): ReactElement {
  const { keys, listed: opens, onOpen } = props;
  const { read } = useContext(PullReadContext);
  const focus = useContext(KeyboardFocusContext);
  const places = usePlaces(props);
  const [unfolded, setUnfolded] = useState(none);
  const [held, setHeld] = useState(none);
  const [revealing, setRevealing] = useState<Revealing>();
  const threads = read?.threads;

  const listed = useMemo(
    () => listedThreads(threads ?? [], places, opens),
    [threads, places, opens],
  );

  const latest = useLatest({ listed: visitableThreads(listed), onOpen });
  const visits = useMemo(() => visiting(focus, () => latest.current), [focus, latest]);
  const reveal = useMemo(() => revealer(focus, setRevealing), [focus]);

  const hints = useContext(KeyHintsContext);
  const hasThreads = hasVisits(visitableThreads(listed));

  useLayoutEffect(() => keys.addThreadSteps(visits.onStep), [keys, visits]);
  useLayoutEffect(() => {
    hints.having({ threads: hasThreads });
  }, [hints, hasThreads]);

  const shown = useMemo<PullThreads>(
    () => ({
      ...visits,
      listed,
      onLines: threadsOnLines(listed, held),
      unfolded,
      onFold: (thread, folded) => {
        setUnfolded((now) => withThread(now, thread, !folded));
      },
      revealing,
      onShow: ({ thread, file }) => {
        if (file !== undefined) {
          setHeld((now) => withThread(now, thread.id, true));
          setUnfolded((now) => withThread(now, thread.id, thread.isResolved));
          reveal(threadKey(thread), file, latest.current.onOpen);
        }
      },
    }),
    [visits, listed, held, unfolded, revealing, reveal, latest],
  );

  return <PullThreadsContext value={shown}>{children(shown)}</PullThreadsContext>;
}
