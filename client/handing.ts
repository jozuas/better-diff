import type { HandedThread } from "../shared/handed";
import type { Went, WorktreeKeeper } from "./feedback";
import type { ListedThread } from "./pull-threads";
import { lastOf } from "./thread-turns";

// How much of what an agent's called is kept with each thread it was sent.
const titleKept = 100;

// How something went to an agent, when it was sent, in milliseconds since 1970, and the versions the
// files it's of were then, by their paths, so far as they could be read.
interface Handing extends Went {
  sent: number;
  versions: ReadonlyMap<string, string>;
}

// The versions the files at the paths are now, by their paths, for something that's about to be sent:
// none where they can't be read, which keeps nothing from being sent.
export async function versionsAt(
  server: Pick<WorktreeKeeper, "readVersions">,
  paths: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const each = [...new Set(paths)];
  const { versions } = await server.readVersions(each).catch(() => ({ versions: [] }));

  return new Map(versions.map((version, at) => [String(each[at]), version]));
}

// The thread, as it was sent to the agent with that, for the workspace to keep.
export function handedWith(
  { thread, path }: Pick<ListedThread, "thread" | "path">,
  { agent, title, queued, after, sent, versions }: Handing,
): HandedThread {
  const version = versions.get(path);

  return {
    thread: thread.id,
    agent,
    title: title.slice(0, titleKept),
    sent,
    last: lastOf(thread),
    after,
    queued,
    ...(version !== undefined && { version }),
  };
}
