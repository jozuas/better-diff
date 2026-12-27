import type { Reply } from "../shared/replies";
import type { ListedThread } from "./pull-threads";
import { straysOf } from "./thread-sections";

// A reply pending, as the review lists it: with the thread it's to, before the first of those to it.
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

// The replies pending: under the file of the thread each is to, in the order of the threads, and those
// to threads the pull request no longer has, as one deleted on GitHub.
export interface RepliesListed {
  files: RepliedFile[];
  strays: Reply[];
}

export function repliesListed(
  pending: readonly Reply[],
  threads: readonly ListedThread[],
): RepliesListed {
  const gone = straysOf(threads, pending);
  const byPath = new Map<string, PendingReply[]>();

  for (const to of threads) {
    const its = pending.filter(({ thread }) => thread === to.thread.id);
    const replies = its.map((reply) => ({ reply, to, isFirst: reply === its[0] }));

    if (replies.length > 0) {
      byPath.set(to.path, [...(byPath.get(to.path) ?? []), ...replies]);
    }
  }

  return {
    files: [...byPath].map(([path, replies]) => ({ path, replies })),
    strays: pending.filter(({ thread }) => gone.includes(thread)),
  };
}

// The same replies, in the order they're listed in.
export function repliesInOrder({ files, strays }: RepliesListed): Reply[] {
  return [...files.flatMap(({ replies }) => replies.map(({ reply }) => reply)), ...strays];
}

// What the review heads a file's replies with, apart from its comments, which its path alone heads.
export function repliedOn(path: string): string {
  return `Replies on ${path}`;
}
