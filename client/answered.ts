import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { isUnfinished } from "../shared/unfinished";
import type { ListedThread } from "./pull-threads";
import { isWrittenSince } from "./thread-turns";
import type { Reader } from "./thread-turns";

// When the viewer last answered each thread in a reply that's still pending, by the thread's ID, in
// milliseconds since 1970, where nobody else has written in it since: so that's their last word in it,
// though it isn't on GitHub yet.
export type Answered = ReadonlyMap<string, number>;

export function answeredIn(
  threads: readonly Pick<PullThread, "id" | "comments">[],
  replies: readonly Reply[],
  viewer: string,
): Answered {
  const answered = new Map<string, number>();

  for (const thread of threads) {
    for (const { thread: to, answers } of replies) {
      if (to === thread.id && answers && !isWrittenSince(thread, answers.last, viewer)) {
        answered.set(to, Math.max(answers.at, answered.get(to) ?? 0));
      }
    }
  }

  return answered;
}

// What the viewer's writing in the threads: the replies pending, finished or not, and the thread that one's
// being written to, by its ID, if one is.
export interface Written {
  replies: readonly Reply[];
  replying: string | undefined;
}

// Those of the threads that are left to someone else to answer: on the viewer's own pull request, but for
// those they've begun a reply to.
export function leftToAnswer(
  threads: readonly ListedThread[],
  { replies, replying }: Written,
  reader: Reader | undefined,
): ListedThread[] {
  const begun = new Set([replying, ...replies.filter(isUnfinished).map(({ thread }) => thread)]);

  return threads.filter(({ thread }) => reader?.isOwn !== true || !begun.has(thread.id));
}

// Whether the viewer has written in a thread since it was sent to an agent, with the last comment it had
// then by its ID: on GitHub, or in a reply that's pending.
export function isAnsweredSince(
  { id, comments }: Pick<PullThread, "id" | "comments">,
  { last, sent }: { last: string; sent: number },
  { viewer, answered }: { viewer: string; answered: Answered },
): boolean {
  const since = comments.slice(comments.findIndex((each) => each.id === last) + 1);

  return since.some(({ author }) => author === viewer) || (answered.get(id) ?? 0) > sent;
}
