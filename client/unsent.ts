import type { PullThread } from "../shared/pull-threads";
import type { Answered } from "./answered";
import type { HandedNote } from "./handed";
import type { ListedThread } from "./pull-threads";
import type { ThreadsToSend } from "./thread-prompt";
import { lastOf } from "./thread-turns";

// Threads that couldn't be sent to an agent, by their IDs, each with its last comment's then: what's said
// of that, since when, in milliseconds since 1970, and whether they were to be sent together, rather than
// one from itself.
export interface Failed {
  threads: ReadonlyMap<string, string>;
  said: string;
  at: number;
  isOfAll: boolean;
}

export function failedToSend(
  { threads }: Pick<ThreadsToSend, "threads">,
  failed: Omit<Failed, "threads">,
): Failed {
  return {
    ...failed,
    threads: new Map(threads.map(({ thread }) => [thread.id, lastOf(thread)])),
  };
}

// What still couldn't be sent, once the threads are sent again: none that any of them was among.
export function failedBut(
  failed: readonly Failed[],
  { threads }: Pick<ThreadsToSend, "threads">,
): readonly Failed[] {
  return failed.filter((each) => threads.every(({ thread }) => !each.threads.has(thread.id)));
}

// What's said of the threads that couldn't be sent, where that was asked for: at each, by its ID, or of
// those that were to be sent together, where that's done.
export interface Unsent {
  threads: ReadonlyMap<string, string>;
  all: string | undefined;
}

// Whether nothing else has been done with any of them since: each is listed, unresolved, with the same
// last comment, and the viewer hasn't answered it.
function isStillSo(
  { threads, at }: Failed,
  listed: ReadonlyMap<string, PullThread>,
  answered: Answered,
): boolean {
  return [...threads].every(([id, last]) => {
    const thread = listed.get(id);
    const isAsItWas = thread?.isResolved === false && lastOf(thread) === last;

    return isAsItWas && (answered.get(id) ?? 0) <= at;
  });
}

export function unsentOf(
  failed: readonly Failed[],
  listed: readonly Pick<ListedThread, "thread">[],
  answered: Answered,
): Unsent {
  const byId = new Map(listed.map(({ thread }) => [thread.id, thread]));
  const still = failed.filter((each) => isStillSo(each, byId, answered));

  return {
    threads: new Map(
      still.flatMap(({ threads, said, isOfAll }) =>
        isOfAll ? [] : Array.from(threads.keys(), (id) => [id, said] as const),
      ),
    ),
    all: still.findLast(({ isOfAll }) => isOfAll)?.said,
  };
}

// What a thread says of being sent to an agent: how far the one it was last sent to has got with it, and
// why it couldn't be sent since.
interface SentSaid {
  note: HandedNote | undefined;
  why: string | undefined;
}

interface SaidOfAll {
  notes: ReadonlyMap<string, HandedNote>;
  unsent: Pick<Unsent, "threads">;
}

// The same, of the thread with the ID, while there's something to say.
export function sentSaid(
  { notes, unsent }: SaidOfAll,
  { id }: Pick<PullThread, "id">,
): SentSaid | undefined {
  const said = { note: notes.get(id), why: unsent.threads.get(id) };

  return said.note === undefined && said.why === undefined ? undefined : said;
}

// The ID of a part of what's said of sending a thread, by that of all of it: of an agent, the last it was
// sent to the first and the others after it, of how long that's been so, or of why it couldn't be sent.
export function partId(all: string, part: number | "since" | "why"): string {
  return `${all}-${part}`;
}

// What a thread's described by, as a list of IDs, by that of all that's said of sending it: nothing, where
// nothing's said of that. It's each part's own, as what's in a control is read by the control's name.
export function describedBy(
  sends: SaidOfAll,
  thread: Pick<PullThread, "id">,
  all: string,
): string | undefined {
  const said = sentSaid(sends, thread);

  if (said === undefined) {
    return undefined;
  }

  const { note, why } = said;
  const others = note?.others.map((_, at) => partId(all, at + 1)) ?? [];

  return [
    ...(note === undefined ? [] : [partId(all, 0)]),
    ...(note?.since === undefined ? [] : [partId(all, "since")]),
    ...others,
    ...(why === undefined ? [] : [partId(all, "why")]),
  ].join(" ");
}
