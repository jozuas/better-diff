import { ownReviews } from "../shared/own-review";
import type { PullThread, ThreadComment, ThreadsRead } from "../shared/pull-threads";
import type { SeenThread } from "../shared/review";
import { mentions } from "./mentions";

type Commented = Pick<PullThread, "comments">;

// Who reads the pull request, as GitHub knows them, and whether it's their own.
export type Reader = Pick<ThreadsRead, "viewer" | "isOwn">;

// The comments of a thread that GitHub doesn't hide.
function said({ comments }: Commented): ThreadComment[] {
  return comments.filter(({ hidden }) => hidden === null);
}

// The thread's last comment, by its ID.
export function lastOf({ comments }: Commented): string {
  return String(comments.at(-1)?.id);
}

// Whether someone other than the viewer has written in the thread since that comment, by its ID, was
// the last in it, or it's gone, so that there's no telling.
export function isWrittenSince(
  { comments }: Commented,
  last: string,
  viewer: string | undefined,
): boolean {
  const others = comments.findLastIndex(({ author }) => author !== viewer);

  return comments.slice(Math.max(others, 0)).every(({ id }) => id !== last);
}

// Whether GitHub hides all that a thread says.
export function isHidden(thread: Commented): boolean {
  return said(thread).length === 0;
}

// Whether a thread counts as one still to resolve, as one GitHub hides all of doesn't.
export function isUnresolved(thread: Pick<PullThread, "comments" | "isResolved">): boolean {
  return !thread.isResolved && !isHidden(thread);
}

// Whether a thread waits for the reader: someone else has the last word in it, and it's on their own
// pull request, or they've written in it, or that mentions them. Of one that's resolved, only where that's
// been written since, as far as can be told, as GitHub doesn't say when it was resolved: where the reader
// resolved it, since it was as the workspace keeps that they've seen it, and else, not by who resolved it,
// and after something of the reader's, or on their own pull request, of someone else's.
export function isWaiting(
  thread: Pick<PullThread, "id" | "comments" | "isResolved" | "resolvedBy">,
  { viewer, isOwn }: Reader,
  seen: readonly SeenThread[] = [],
): boolean {
  const last = said(thread).at(-1);

  if (last === undefined || last.author === viewer) {
    return false;
  }

  const { comments, isResolved, resolvedBy } = thread;
  const hasWritten = comments.some(({ author }) => author === viewer);

  if (!isResolved) {
    return isOwn || hasWritten || mentions(last.body, viewer);
  }

  if (resolvedBy === viewer) {
    const kept = seen.find((each) => each.thread === thread.id);

    return (
      kept !== undefined &&
      comments.indexOf(last) > comments.findLastIndex(({ id }) => id === kept.last)
    );
  }

  return (
    resolvedBy !== last.author &&
    (hasWritten || (isOwn && comments.some(({ author }) => author !== last.author)))
  );
}

// When the viewer last had a word on all of the pull request, in milliseconds since 1970, if they've
// written on it: in the last review of theirs that says something of it, or before one does, as they
// first wrote in a thread, since an answer in one says nothing of the others.
export function lastWordOf(
  read: Pick<ThreadsRead, "viewer" | "threads" | "reviews">,
): number | undefined {
  const answers = read.threads
    .flatMap(({ comments }) => comments)
    .flatMap(({ author, written }) => (author === read.viewer ? [written] : []));

  return ownReviews(read).at(-1)?.submitted ?? answers.toSorted((one, other) => one - other)[0];
}

// The comments someone else has written in the thread since the viewer's last word in it, and on all of
// the pull request, if they've had one. In a thread the viewer resolved, any but its first can be since
// they did, whether they've had one or not.
export function newIn(
  { comments, isResolved, resolvedBy }: Pick<PullThread, "comments" | "isResolved" | "resolvedBy">,
  viewer: string,
  lastWord?: number,
): ThreadComment[] {
  const isSettled = isResolved && resolvedBy === viewer;
  const since = lastWord ?? (isSettled ? -Infinity : Infinity);
  const answered = comments.findLastIndex(({ author }) => author === viewer);
  const after = Math.max(answered, isSettled ? 0 : -1) + 1;

  return said({ comments: comments.slice(after) }).filter(({ written }) => written > since);
}

// Whether someone else resolved a thread the viewer started, with nothing said since the viewer's last
// word in it, where GitHub says who did.
export function isUnanswered(
  thread: Pick<PullThread, "comments" | "isResolved" | "resolvedBy">,
  viewer: string,
): boolean {
  const { comments, isResolved, resolvedBy } = thread;

  return (
    isResolved &&
    resolvedBy !== null &&
    resolvedBy !== viewer &&
    comments[0]?.author === viewer &&
    said(thread).at(-1)?.author === viewer
  );
}

// Whether there are any.
export function isNew(...read: Parameters<typeof newIn>): boolean {
  return newIn(...read).length > 0;
}
