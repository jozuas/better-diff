import type { NotResolved } from "../shared/posting";
import type { Contents } from "./attempt-contents";
import type { Finished, Posted, PostingOn, Resolved, Started } from "./attempts";

// What came of resolving a thread: it's resolved, or was already, or why it isn't.
export type Resolution = { kind: "resolved" } | { kind: "already" } | NotResolved["why"];

// What finishing asks beside the workspace.
export interface Resolves {
  // Resolves the thread on the host, unless someone else has written in it since it had just the
  // comments seen.
  resolve: (host: string, thread: string, seen: readonly string[]) => Promise<Resolution>;
}

type Left = NonNullable<Posted["resolves"]>;

// Resolves the threads one after another, as GitHub limits how much it's changed at once.
async function resolveAll(
  { host, threads: [first, ...rest] }: Left,
  resolve: Resolves["resolve"],
): Promise<Resolved> {
  if (first === undefined) {
    return { resolved: 0, unresolved: [] };
  }

  const { thread, seen } = first;
  const came = await resolve(host, thread, seen);
  const others = await resolveAll({ host, threads: rest }, resolve);

  if (came.kind === "already") {
    return others;
  }

  return came.kind === "resolved"
    ? { ...others, resolved: others.resolved + 1 }
    : { ...others, unresolved: [{ thread, why: came }, ...others.unresolved] };
}

// Resolves the threads left to of an attempt that posted its replies, if any are, and has the workspace
// keep what came of that. They're resolved once, whatever comes of it, but where that isn't kept, as
// where the server stops in between, again: one that's resolved stays so.
async function resolveLeft(
  on: PostingOn,
  { resolve }: Resolves,
  id: string,
  posted: Posted,
): Promise<Resolved> {
  if (posted.resolves === null) {
    return { resolved: 0, unresolved: [] };
  }

  const came = await resolveAll(posted.resolves, resolve);

  await on.resolved(id, posted, came);

  return came;
}

// The same of each of the attempts, one after another.
export async function resolveEach(
  on: PostingOn,
  around: Resolves,
  [first, ...rest]: readonly [string, Posted][],
): Promise<void> {
  if (first !== undefined) {
    await resolveLeft(on, around, ...first);
    await resolveEach(on, around, rest);
  }
}

// Has what an attempt posted no longer pend, and then resolves the threads its replies are to, so that
// none is before its reply is known to be on GitHub, and says what came of them, and of the message since.
export async function finish(
  on: PostingOn,
  around: Resolves,
  id: string,
  attempt: Started,
  posted: Contents,
): Promise<Finished> {
  const kept = await on.clear(id, attempt, posted);
  const came = await resolveLeft(on, around, id, kept);
  const { since } = kept.summary;

  return { ...came, ...(since !== undefined && { since }) };
}
