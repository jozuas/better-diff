import type { ThreadsRead } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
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

// The same, as the review closes: nothing, once it has shown it.
export function onceClosed(told: LastTold | undefined): LastTold | undefined {
  return told?.hasShown === true ? undefined : told;
}

// What the pull request is known to be by: its key, and what was last read of it, if it was.
interface PullNow extends Pick<PullRead, "asOf"> {
  pull: string;
  read: Pick<ThreadsRead, "threads"> | undefined;
}

// What's pending now.
export interface PendingNow {
  comments: readonly Pick<ReviewComment, "id">[];
  replies: readonly Pick<Reply, "id">[];
}

// Whether each of the IDs is one of those pending.
function areAll(ids: readonly number[], pending: readonly { id: number }[]): boolean {
  return ids.every((id) => pending.some((each) => each.id === id));
}

// Whether it's still so, by what's pending, and the pull request as it was last read: all of the comments
// and replies pending that it says are, or any of the threads unresolved that it says are, and where it's
// so only until GitHub's read again, not since.
function isStill(
  { notice, at }: LastTold,
  { comments, replies }: PendingNow,
  { read, asOf = 0 }: PullNow,
): boolean {
  const { left = [], strays = [], unresolved = [], isUntilRead = false } = notice;

  const resolved = new Set(
    read?.threads.filter(({ isResolved }) => isResolved).map(({ id }) => id),
  );

  const pends = left.length + strays.length;
  const isLeft = pends > 0 && areAll(left, comments) && areAll(strays, replies);
  const isUnresolved = unresolved.some((thread) => !resolved.has(thread));
  const leavesNothing = pends + unresolved.length === 0;

  return (isLeft || isUnresolved || leavesNothing) && !(isUntilRead && asOf > at);
}

// The same, unless it's no longer so. What came of a try to post to another pull request than the branch
// has is as it was.
export function stillTold(
  told: LastTold | undefined,
  pending: PendingNow,
  now: PullNow,
): LastTold | undefined {
  return told?.pull === now.pull && !isStill(told, pending, now) ? undefined : told;
}

// The same, or where it's that GitHub refused a comment's line, and the pull request turns out to be into
// another branch since, that, and what to do then.
function asRead(notice: ReviewNotice, into: string): ReviewNotice {
  return notice.into === undefined || notice.into === into
    ? notice
    : {
        ...notice,
        said: `Nothing was posted: the pull request is into ${into} now. Post again without what's marked below.`,
      };
}

// What the review says of it, for the pull request with the key alone, as it was last read, if it was.
export function noticeFor(
  told: LastTold | undefined,
  pull: string,
  read: Pick<ThreadsRead, "into"> | undefined,
): ReviewNotice | undefined {
  const notice = told?.pull === pull ? told.notice : undefined;

  return notice && read ? asRead(notice, read.into) : notice;
}
