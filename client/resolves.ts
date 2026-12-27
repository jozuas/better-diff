import { writtenSince } from "../shared/pull-threads";
import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import type { Note } from "./review-text";
import { authorOf } from "./thread-said";

// The pull request, as its threads were last read.
type Read = Pick<ThreadsRead, "threads" | "viewer">;

// Whether a reply to the thread can have it resolved once it's posted: while GitHub lets the viewer
// resolve it, and it isn't resolved.
export function isResolvable({ canResolve, isResolved }: PullThread): boolean {
  return canResolve && !isResolved;
}

// A thread that a reply pending is to resolve, by its ID, and who else has written in it since the reply
// was, if anyone has, for which it stays as it is.
export interface ToResolve {
  thread: string;
  by: string | undefined;
}

// What the reply is to resolve, if anything: nothing once its thread's resolved, or gone.
function resolvedBy({ thread: id, resolves }: Reply, { threads, viewer }: Read): ToResolve[] {
  const thread = threads.find((each) => each.id === id);

  if (resolves === undefined || thread === undefined || thread.isResolved) {
    return [];
  }

  const author = writtenSince(resolves, thread.comments, viewer);

  return [{ thread: id, by: author === undefined ? undefined : authorOf({ author }) }];
}

// What the replies are to, each thread once, by the last reply that's to.
export function toResolveBy(replies: readonly Reply[], read: Read): ToResolve[] {
  const each = replies.flatMap((reply) => resolvedBy(reply, read));

  return [...new Map(each.map((resolving) => [resolving.thread, resolving])).values()];
}

// Whether the reply, if there's one, is to resolve its thread, which nobody else has written in since that
// was asked for, as the pull request was last read, if it was.
export function isToResolve(reply: Reply | undefined, read: Read | undefined): boolean {
  if (reply === undefined || read === undefined) {
    return false;
  }

  return resolvedBy(reply, read).some(({ by }) => by === undefined);
}

// Who has written in a thread since a reply to it was, for which it isn't resolved.
export function writtenSaid(by: string): string {
  return `${by} has written since`;
}

// Whether the reply's thread is one the pull request no longer has, as one deleted on GitHub.
export function isStray({ thread }: Reply, { threads }: Pick<Read, "threads">): boolean {
  return threads.every(({ id }) => id !== thread);
}

// What a reply pending says of its thread, where it's to resolve that, or can't be posted to it.
export function replyNote(reply: Reply, read: Read): Note | undefined {
  const [resolving] = resolvedBy(reply, read);

  if (isStray(reply, read)) {
    return {
      said: "Its thread was deleted. Put it in your message, or delete it",
      isWarning: true,
    };
  }

  if (resolving === undefined) {
    return undefined;
  }

  return resolving.by === undefined
    ? { said: "Resolves once posted", isWarning: false }
    : { said: `Won't resolve: ${writtenSaid(resolving.by)}`, isWarning: true };
}
