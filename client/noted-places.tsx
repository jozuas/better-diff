import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useContext, useMemo, useState } from "react";

import { commentPlacesRpc } from "../shared/posting";
import { reviewBaseOf } from "./branch-review";
import type { Branch } from "./branch-review";
import { pageHere } from "./comment-pulls";
import type { Editing, ReviewComment } from "./comments";
import { PlaceNotesContext, isAsked, lastStarted, placeNotes, startedOf } from "./place-notes";
import { commentPlacesQuery } from "./posting-queries";
import { PullReadContext } from "./pull-context";

interface NotedPlacesProps {
  // The worktree's.
  directory: string;
  hideWhitespace: boolean;
  // Those in the review, and all those pending, and the one being written, if one is.
  comments: readonly ReviewComment[];
  all: readonly ReviewComment[];
  writing: Editing | undefined;
  branch: Branch | null | undefined;
  children: ReactNode;
}

// The new comment being written, or once it isn't, the last one that was.
function useLastStarted(writing: Editing | undefined): Editing | undefined {
  const [last, setLast] = useState<Editing>();
  const now = lastStarted(last, writing);

  if (now !== last) {
    setLast(now);
  }

  return now;
}

// Has the comments in it say where they go on the branch's pull request, once it's been read, as the
// review does, read again as it does, but not as they're written, or that they're for another.
export function NotedPlaces({
  directory,
  hideWhitespace,
  comments,
  all,
  writing,
  branch,
  children,
}: NotedPlacesProps): ReactElement {
  const pull = useContext(PullReadContext);
  const { read } = pull;
  const page = pageHere(pull);
  const isOwn = read?.isOwn;
  const ask = useRpc(commentPlacesRpc);
  const base = reviewBaseOf(branch);
  const last = useLastStarted(writing);

  const pending = useQuery({
    ...commentPlacesQuery(directory, read, base, hideWhitespace, comments, ask),
    enabled: comments.length > 0,
  });

  // Where another was started before, it went there.
  const { placeholderData: _, ...query } = commentPlacesQuery(
    directory,
    read,
    base,
    hideWhitespace,
    startedOf(last),
    ask,
  );

  const { data: started } = useQuery({ ...query, enabled: isAsked(last, writing) });
  const { data: places } = pending;

  const notes = useMemo(
    () => placeNotes({ page, isOwn, comments: all, places, last, started, writing }),
    [page, isOwn, all, places, last, started, writing],
  );

  return <PlaceNotesContext value={notes}>{children}</PlaceNotesContext>;
}
