import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { SeenThread } from "../shared/review";
import type { Answered } from "./answered";
import type { ThreadSection } from "./groups";
import type { ListedThread } from "./pull-threads";
import type { HeldThread } from "./thread-sections";
import { isNew, isUnanswered, isWaiting, lastOf, lastWordOf } from "./thread-turns";
import type { Reader } from "./thread-turns";

type Read = Pick<ThreadsRead, "viewer" | "isOwn" | "threads" | "reviews">;

// Whether a thread's resolved, and nobody waits in it for the viewer, so that all there is to do with
// what's new in it is to go to it.
function isOver(thread: PullThread, reader: Reader, seen: readonly SeenThread[]): boolean {
  return thread.isResolved && !isWaiting(thread, reader, seen);
}

function isSeen(thread: PullThread, seen: readonly SeenThread[]): boolean {
  const last = lastOf(thread);

  return seen.some((each) => each.thread === thread.id && each.last === last);
}

// The threads there's something new in for the viewer, by their IDs: a comment of someone else's since
// the viewer's last word on the pull request, or that someone else resolved theirs without a word, but
// for those that are over that the viewer's been on since, and those they've answered in a reply that's
// pending.
export function newsOf(
  read: Read | undefined,
  seen: readonly SeenThread[],
  answered: Answered = new Map(),
): ReadonlySet<string> {
  if (read === undefined) {
    return new Set();
  }

  const { viewer, threads } = read;
  const lastWord = lastWordOf(read);

  const news = threads.filter(
    (thread) =>
      (isNew(thread, viewer, lastWord) || isUnanswered(thread, viewer)) &&
      !answered.has(thread.id) &&
      !(isOver(thread, read, seen) && isSeen(thread, seen)),
  );

  return new Set(news.map(({ id }) => id));
}

// The same, while threads are held, which stay new until they're let go, where they were as focus came to
// them.
export function newsShown(
  read: Read | undefined,
  seen: readonly SeenThread[],
  answered: Answered,
  held: readonly HeldThread[] = [],
): ReadonlySet<string> {
  const stillNew = new Set(held.flatMap((each) => (each.isNew ? [each.id] : [])));

  return newsOf(
    read,
    seen.filter(({ thread }) => !stillNew.has(thread)),
    answered,
  );
}

// What the workspace is to keep of the thread the viewer's on, by its ID, if it's one that's over with
// something new in it.
export function seenOn(
  focused: string | undefined,
  read: Read | undefined,
  seen: readonly SeenThread[],
): SeenThread | undefined {
  if (read === undefined) {
    return undefined;
  }

  const thread = read.threads.find(({ id }) => id === focused);

  return thread !== undefined && isOver(thread, read, seen) && newsOf(read, seen).has(thread.id)
    ? { thread: thread.id, last: lastOf(thread) }
    : undefined;
}

// How many of a section's threads its heading says there's something new in: of the resolved ones, which
// are out of sight at first.
export function freshIn(
  section: ThreadSection,
  threads: readonly Pick<ListedThread, "thread">[],
  news: ReadonlySet<string>,
): number {
  return section === "resolved" ? threads.filter(({ thread }) => news.has(thread.id)).length : 0;
}
