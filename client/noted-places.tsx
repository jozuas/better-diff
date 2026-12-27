import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useContext, useMemo, useState } from "react";

import { commentPlacesRpc } from "../shared/posting";
import { reviewBaseOf } from "./branch-review";
import type { Branch } from "./branch-review";
import type { Editing, ReviewComment } from "./comments";
import { lastStarted, notedOn, placeNotes, PlaceNotesContext, startedOf } from "./place-notes";
import { commentPlacesQuery } from "./posting-queries";
import { PullReadContext } from "./pull-context";

interface NotedPlacesProps {
  // The worktree's.
  directory: string;
  hideWhitespace: boolean;
  // Those pending, and the one being written, if one is.
  comments: readonly ReviewComment[];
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

// Has the comments in it say where they go on the branch's pull request, where that's someone else's,
// once it's been read, as the review does, read again as it does, but not as they're written.
export function NotedPlaces({
  directory,
  hideWhitespace,
  comments,
  writing,
  branch,
  children,
}: NotedPlacesProps): ReactElement {
  const read = notedOn(useContext(PullReadContext).read);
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

  const { data: started } = useQuery({ ...query, enabled: last !== undefined && last === writing });
  const places = read === undefined ? undefined : pending.data;

  const notes = useMemo(
    () => placeNotes({ comments, places, last, started, writing }),
    [comments, places, last, started, writing],
  );

  return <PlaceNotesContext value={notes}>{children}</PlaceNotesContext>;
}
