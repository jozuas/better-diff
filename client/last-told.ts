import type { ThreadsRead } from "../shared/pull-threads";
import type { ReviewComment } from "../shared/review";
import type { ReviewNotice } from "./posting-told";
import type { PullRead } from "./pull-context";

// What came of the last try to send the review, or to post it, for as long as the review says it.
export interface LastTold {
  notice: ReviewNotice;
  // The pull request the branch had then, by its key.
  pull: string;
  // When it was told, in milliseconds since 1970.
  at: number;
  // Whether the review has shown it.
  hasShown: boolean;
}

export function toldNow(
  notice: ReviewNotice | undefined,
  pull: string,
  hasShown: boolean,
): LastTold | undefined {
  return notice && { notice, pull, at: Date.now(), hasShown };
}

// The same, as the review opens, which shows it.
export function shownOnce(told: LastTold | undefined): LastTold | undefined {
  return told && { ...told, hasShown: true };
}

function leavesNothing({ left = [], unresolved = [] }: ReviewNotice): boolean {
  return left.length + unresolved.length === 0;
}

// The same, as the review closes: nothing, once it has shown it, but where it says what's still to be
// done of what was posted.
export function onceClosed(told: LastTold | undefined): LastTold | undefined {
  return told?.hasShown === true && leavesNothing(told.notice) ? undefined : told;
}

// What the pull request is known to be by: its key, and what was last read of it, if it was.
interface PullNow extends Pick<PullRead, "asOf"> {
  pull: string;
  read: Pick<ThreadsRead, "threads"> | undefined;
}

// Whether it's still so, by the comments pending, and the pull request as it was last read: all of the
// comments pending that it says are, or any of the threads unresolved that it says are, and where it's
// so only until GitHub's read again, not since.
function isStill(
  { notice, at }: LastTold,
  comments: readonly Pick<ReviewComment, "id">[],
  { read, asOf = 0 }: PullNow,
): boolean {
  const { left = [], unresolved = [], isUntilRead = false } = notice;
  const pending = new Set(comments.map(({ id }) => id));
  const resolved = new Set(read?.threads.flatMap(({ id, isResolved }) => (isResolved ? [id] : [])));
  const isLeft = left.length > 0 && left.every((id) => pending.has(id));
  const isUnresolved = unresolved.some((thread) => !resolved.has(thread));

  return (isLeft || isUnresolved || leavesNothing(notice)) && !(isUntilRead && asOf > at);
}

// The same, unless it's no longer so. What came of a try to post to another pull request than the branch
// has is as it was.
export function stillTold(
  told: LastTold | undefined,
  comments: Parameters<typeof isStill>[1],
  now: PullNow,
): LastTold | undefined {
  return told?.pull === now.pull && !isStill(told, comments, now) ? undefined : told;
}

// What the review says of it, for the pull request with the key alone.
export function noticeFor(told: LastTold | undefined, pull: string): ReviewNotice | undefined {
  return told?.pull === pull ? told.notice : undefined;
}
