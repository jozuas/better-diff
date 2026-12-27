import type { HandedThread } from "../shared/handed";
import type { ReviewComment } from "./comments";
import type { Handing } from "./feedback";
import { sentOf } from "./handed";
import type { ListedThread } from "./pull-threads";
import { lastOf } from "./thread-turns";

// How much of what an agent's called is kept with each thread it was sent.
const titleKept = 100;

// The threads agents were sent before, as they're kept, and who reads them, once that's known.
export interface SentBefore {
  kept: readonly HandedThread[];
  viewer: string | undefined;
}

type Sent = Pick<ListedThread, "thread" | "path">;

// The thread, as it was sent to the agent with that, for the workspace to keep. One sent again, while
// there's still something to say of when it was before, keeps the version its file was then, as what's
// been done for it since is no less so.
export function handedWith(
  each: Sent,
  { versions, title, ...went }: Handing,
  { kept, viewer }: SentBefore,
): HandedThread {
  const { thread, path } = each;
  const version = sentOf(each, kept, viewer)?.version ?? versions.get(path);

  return {
    ...went,
    title: title.slice(0, titleKept),
    thread: thread.id,
    last: lastOf(thread),
    ...(version !== undefined && { version }),
  };
}

// The threads listed, as they're sent again with a review of the comments that went to the agent they were
// last sent to, where one of the comments is on their file, while there's something to say of that: what
// the agent does then is likely about them too.
export function handedAgain(
  listed: readonly Sent[],
  comments: readonly Pick<ReviewComment, "path">[],
  handing: Handing,
  before: SentBefore,
): HandedThread[] {
  const paths = new Set(comments.map(({ path }) => path));

  const again = listed.filter(
    (each) =>
      paths.has(each.path) && sentOf(each, before.kept, before.viewer)?.agent === handing.agent,
  );

  return again.map((each) => handedWith(each, handing, before));
}
