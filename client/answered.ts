import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { isWrittenSince } from "./thread-turns";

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
