import type { PullThread } from "../shared/pull-threads";
import { isStuck, lastOf } from "./handed";
import type { HandedNote } from "./handed";
import type { ListedThread } from "./pull-threads";
import { isHidden, isWaiting } from "./thread-turns";
import type { Reader } from "./thread-turns";

// What tells whose turn each of the pull request's threads is: who reads it, and what each says of the
// agent it was last sent to, by its ID.
export interface Turns extends Reader {
  notes: ReadonlyMap<string, HandedNote>;
}

// The same, of the pull request as it's read.
export function turnsOf({ viewer, isOwn }: Reader, notes: Turns["notes"]): Turns {
  return { viewer, isOwn, notes };
}

// Whose turn a thread is: the viewer's, an agent's of theirs, or somebody else's.
type Turn = "viewer" | "agent" | "other";

const withAgent = new Set(["sending", "queued", "with"]);

// Whether the viewer has to look at what came of sending a thread to an agent: it needs permission, or
// it's over, and nobody's written in the thread since it was sent.
function isBack(thread: Pick<PullThread, "comments">, { standing, last }: HandedNote): boolean {
  return standing === "permission" || last === lastOf(thread);
}

// Whose turn a thread is. On the viewer's own pull request, that's an agent's while one has it, and
// theirs once that's stopped at it, and else by who has the last word in it.
export function turnOn(thread: PullThread, { notes, ...reader }: Turns): Turn {
  if (isHidden(thread)) {
    return "other";
  }

  const note = reader.isOwn && !thread.isResolved ? notes.get(thread.id) : undefined;

  if (note !== undefined && withAgent.has(note.standing)) {
    return "agent";
  }

  return isWaiting(thread, reader) || (note !== undefined && isBack(thread, note))
    ? "viewer"
    : "other";
}

// How many of the threads are the turn of each that's counted: none while nobody's known to read them.
export function turnsOn(
  threads: readonly ListedThread[],
  turns?: Turns,
): Record<"waiting" | "withAgents", number> {
  if (turns === undefined) {
    return { waiting: 0, withAgents: 0 };
  }

  const each = threads.map(({ thread }) => turnOn(thread, turns));

  return {
    waiting: each.filter((turn) => turn === "viewer").length,
    withAgents: each.filter((turn) => turn === "agent").length,
  };
}

// What the threads say of the agents that are stuck at them, each once, until the viewer's written there
// since.
export function stuckOn(
  threads: readonly ListedThread[],
  notes: ReadonlyMap<string, HandedNote>,
): string[] {
  const said = threads.flatMap(({ thread }) => {
    const note = notes.get(thread.id);

    return note !== undefined && isStuck(note) && isBack(thread, note) ? [note.says] : [];
  });

  return [...new Set(said)];
}
