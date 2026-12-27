import type { PullThread } from "../shared/pull-threads";
import type { SeenThread } from "../shared/review";
import { saidWhole } from "./agent-said";
import type { AgentSaid } from "./agent-said";
import { isAnsweredSince } from "./answered";
import type { Answered } from "./answered";
import { isStuck, stillHaving } from "./handed";
import type { HandedNote } from "./handed";
import type { ListedThread } from "./pull-threads";
import { isHidden, isWaiting, isWrittenSince } from "./thread-turns";
import type { Reader } from "./thread-turns";

// What tells whose turn each of the pull request's threads is, but for what's written in it on GitHub:
// what each says of the agent it was last sent to, by its ID, those the viewer has answered in a reply
// that's pending, and the resolved ones they've seen, or resolved here, as they were then.
export interface TurnsHere {
  notes: ReadonlyMap<string, HandedNote>;
  answered: Answered;
  seen: readonly SeenThread[];
}

// The same, and who reads it.
export interface Turns extends Reader, TurnsHere {}

export function turnsOf({ viewer, isOwn }: Reader, { notes, answered, seen }: TurnsHere): Turns {
  return { viewer, isOwn, notes, answered, seen };
}

// Whose turn a thread is: the viewer's, an agent's of theirs, or somebody else's.
type Turn = "viewer" | "agent" | "other";

// Whether an agent goes on with a thread by itself, or is being sent it, and none needs permission to.
function isWithAgent(note: HandedNote): boolean {
  const still = stillHaving(note);

  return !still.some(isStuck) && (note.standing === "sending" || still.length > 0);
}

// Whether the viewer has to look at what came of sending a thread to an agent: it needs permission, or
// it's over, and the viewer hasn't written in the thread since it was sent.
function isBack(
  thread: Pick<PullThread, "id" | "comments">,
  note: HandedNote,
  turns: Pick<Turns, "viewer" | "answered">,
): boolean {
  return stillHaving(note).some(isStuck) || !isAnsweredSince(thread, note, turns);
}

// Whose turn a thread is. On the viewer's own pull request, that's an agent's while one has it, unless
// someone else has written in it since, which the agent hasn't heard, and the viewer's once that's
// stopped at it, and else by who has the last word in it, which the viewer has once they've a reply
// pending.
export function turnOn(thread: PullThread, turns: Turns): Turn {
  if (isHidden(thread)) {
    return "other";
  }

  const { viewer, isOwn, notes, answered, seen } = turns;
  const note = isOwn && !thread.isResolved ? notes.get(thread.id) : undefined;
  const isAsked = isWaiting(thread, turns, seen) && !answered.has(thread.id);

  if (note !== undefined && isWithAgent(note)) {
    return isAsked && isWrittenSince(thread, note.last, viewer) ? "viewer" : "agent";
  }

  return isAsked || (note !== undefined && isBack(thread, note, turns)) ? "viewer" : "other";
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

// What the threads say of the agents that are stuck at them, each once: of one that needs permission, and
// of one that failed, until the viewer's written there since.
export function stuckOn(
  threads: readonly ListedThread[],
  turns: Omit<Turns, "isOwn" | "seen">,
): AgentSaid[] {
  const stuck = threads.flatMap(({ thread }) => {
    const note = turns.notes.get(thread.id);
    const asking = stillHaving(note).filter(isStuck);

    return note?.standing === "failed" && !isAnsweredSince(thread, note, turns)
      ? [note, ...asking]
      : asking;
  });

  return [...new Map(stuck.map(({ says }) => [saidWhole(says), says])).values()];
}
