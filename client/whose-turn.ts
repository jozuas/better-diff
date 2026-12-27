import type { PullThread } from "../shared/pull-threads";
import { saidWhole } from "./agent-said";
import type { AgentSaid } from "./agent-said";
import type { Answered } from "./answered";
import { isStuck } from "./handed";
import type { HandedNote } from "./handed";
import type { ListedThread } from "./pull-threads";
import { isHidden, isWaiting, lastOf } from "./thread-turns";
import type { Reader } from "./thread-turns";

// What tells whose turn each of the pull request's threads is, but for what's written in it on GitHub:
// what each says of the agent it was last sent to, by its ID, and those the viewer has answered in a
// reply that's pending.
export interface TurnsHere {
  notes: ReadonlyMap<string, HandedNote>;
  answered: Answered;
}

// The same, and who reads it.
export interface Turns extends Reader, TurnsHere {}

export function turnsOf({ viewer, isOwn }: Reader, { notes, answered }: TurnsHere): Turns {
  return { viewer, isOwn, notes, answered };
}

// Whose turn a thread is: the viewer's, an agent's of theirs, or somebody else's.
type Turn = "viewer" | "agent" | "other";

const withAgent = new Set(["sending", "queued", "with"]);

// Whether the viewer has to look at what came of sending a thread to an agent: it needs permission, or
// it's over, and nobody's written in the thread since it was sent, on GitHub or in a reply that's pending.
function isBack(
  thread: Pick<PullThread, "id" | "comments">,
  { standing, last, sent }: HandedNote,
  answered: Answered,
): boolean {
  const at = answered.get(thread.id) ?? 0;

  return standing === "permission" || (last === lastOf(thread) && at <= sent);
}

// Whose turn a thread is. On the viewer's own pull request, that's an agent's while one has it, and
// theirs once that's stopped at it, and else by who has the last word in it, which the viewer has once
// they've a reply pending.
export function turnOn(thread: PullThread, { notes, answered, ...reader }: Turns): Turn {
  if (isHidden(thread)) {
    return "other";
  }

  const note = reader.isOwn && !thread.isResolved ? notes.get(thread.id) : undefined;

  if (note !== undefined && withAgent.has(note.standing)) {
    return "agent";
  }

  const isAsked = isWaiting(thread, reader) && !answered.has(thread.id);

  return isAsked || (note !== undefined && isBack(thread, note, answered)) ? "viewer" : "other";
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
  { notes, answered }: TurnsHere,
): AgentSaid[] {
  const said = threads.flatMap(({ thread }): [string, AgentSaid][] => {
    const note = notes.get(thread.id);

    return note !== undefined && isStuck(note) && isBack(thread, note, answered)
      ? [[saidWhole(note.says), note.says]]
      : [];
  });

  return [...new Map(said).values()];
}
