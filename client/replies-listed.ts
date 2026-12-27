import type { Reply } from "../shared/replies";
import type { ListedThread } from "./pull-threads";
import { straysOf } from "./thread-sections";
import { unsavedFirst } from "./unsaved";

// A reply pending, or the one being written, as the review lists it: with the thread it's to, before the
// first of those to it.
interface PendingReply {
  reply: Reply;
  to: ListedThread;
  isFirst: boolean;
}

// The replies the review lists of a file, by its path.
interface RepliedFile {
  path: string;
  replies: PendingReply[];
}

// The replies pending: under the file of the thread each is to, in the order of the threads, after the
// one being written, and those to threads the pull request no longer has, as one deleted on GitHub.
export interface RepliesListed {
  files: RepliedFile[];
  strays: Reply[];
}

function headed(listed: readonly Omit<PendingReply, "isFirst">[]): PendingReply[] {
  const replies = unsavedFirst(listed, ({ reply }) => reply.id);

  return replies.map(({ reply, to }, at) => ({
    reply,
    to,
    isFirst: replies[at - 1]?.to !== to,
  }));
}

export function repliesListed(
  pending: readonly Reply[],
  threads: readonly ListedThread[],
): RepliesListed {
  const gone = straysOf(threads, pending);

  const listed = threads.flatMap((to) =>
    pending.flatMap((reply) => (reply.thread === to.thread.id ? [{ reply, to }] : [])),
  );

  return {
    files: [...new Set(listed.map(({ to }) => to.path))].map((path) => ({
      path,
      replies: headed(listed.filter(({ to }) => to.path === path)),
    })),
    strays: pending.filter(({ thread }) => gone.includes(thread)),
  };
}

// The same replies, in the order they're listed in.
export function repliesInOrder({ files, strays }: RepliesListed): Reply[] {
  return [...files.flatMap(({ replies }) => replies.map(({ reply }) => reply)), ...strays];
}

// What heads the replies to threads the pull request no longer has, which can still be edited and deleted.
export const repliedToDeleted = "Replies to deleted threads";

// What the review heads a file's replies with, apart from its comments, which its path alone heads.
export function repliedOn(path: string): string {
  return `Replies on ${path}`;
}
