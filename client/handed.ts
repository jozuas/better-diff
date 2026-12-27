import { createContext } from "react";

import type { HandedChange, HandedThread } from "../shared/handed";
import { handedChangedBy } from "../shared/kept-handed";
import type { PullThread } from "../shared/pull-threads";
import type { TextLook } from "./actions";
import { stateOf } from "./comments";
import type { AgentNow } from "./comments";
import { heardAt, isAtWork } from "./feedback";
import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { lastSaid } from "./thread-turns";
import type { Reader } from "./thread-turns";

// The threads the workspace's agents were sent, each as it last was, and what changes them.
export interface KeptHanded {
  threads: readonly HandedThread[];
  onChange: (...changes: HandedChange[]) => void;
}

// The panel's, and none outside it.
// Stryker disable next-line ObjectLiteral,ArrayDeclaration: what shows threads shows in the panel, which gives its own.
export const KeptHandedContext = createContext<KeptHanded>({ threads: [], onChange: () => {} });

// How far an agent has got with a thread: it's being sent it, or it has it waiting for another turn
// to end, or has it, or whichever of those turns it's taking goes no further without permission, its
// turn on it ended, or failed, or it has neither it nor a turn it could wait for, as once what waits
// is dropped, or the host no longer has the agent, so there's no telling.
type Standing =
  | "sending"
  | "queued"
  | "with"
  | "permission"
  | "finished"
  | "failed"
  | "dropped"
  | "unknown";

// Agents as last read, by their IDs: null for one the host no longer has.
export type AgentsNow = ReadonlyMap<string, AgentNow | null>;

// Whether the agent has what it was sent, as last read: once the host says it was sent something
// after what it had been before, or from the start, for one started with it.
function hasIt({ after }: HandedThread, agent: AgentNow): boolean {
  return after === null || heardAt(agent) > after;
}

// How far the agent has got with what it was sent, by what it's doing. By when it has it, it's taking
// a turn, so that one that then isn't has ended it.
function standingNow(sent: HandedThread, agent: AgentNow): Standing {
  if (stateOf(agent) === "permission") {
    return "permission";
  }

  const working = isAtWork(agent);

  if (hasIt(sent, agent)) {
    const over = agent.status === "error" ? "failed" : "finished";

    return working ? "with" : over;
  }

  const waiting = working ? "queued" : "dropped";

  return sent.queued ? waiting : "with";
}

// The same, as it's kept, or by the agent, or until that's read, as it was sent it.
function standingOf(sent: HandedThread, agent: AgentNow | null | undefined): Standing {
  const { ended, queued } = sent;

  if (ended !== undefined) {
    return ended.failed ? "failed" : "finished";
  }

  if (agent === null) {
    return "unknown";
  }

  if (agent === undefined) {
    return queued ? "queued" : "with";
  }

  return standingNow(sent, agent);
}

// What a thread says of the agent it was sent to, called the title.
const said: Record<Standing, (title: string) => string> = {
  sending: (title) => `Sending to ${title}…`,
  queued: (title) => `Queued for ${title}`,
  with: (title) => `With ${title}`,
  permission: (title) => `${title} needs permission`,
  finished: (title) => `${title} finished`,
  failed: (title) => `${title} failed`,
  dropped: (title) => `Not started by ${title}`,
  unknown: (title) => `Sent to ${title}`,
};

// What a thread says of the agent it was last sent to, and since when that's so, in milliseconds
// since 1970, where it's told how long ago that was.
export interface HandedNote {
  standing: Standing;
  says: string;
  since: number | undefined;
  // The thread's last comment as it was sent, by its ID.
  last: string;
}

// Whether an agent goes no further with a thread by itself, as it needs permission, or failed.
export function isStuck({ standing }: Pick<HandedNote, "standing">): boolean {
  return standing === "permission" || standing === "failed";
}

// A thread, wherever it is here.
type OnGitHub = Pick<ListedThread, "thread">;

// The thread's last comment, by its ID.
export function lastOf({ comments }: Pick<PullThread, "comments">): string {
  return String(comments.at(-1)?.id);
}

// Whether someone other than the viewer has written in the thread since that comment, by its ID, was
// the last in it, or it's gone, so that there's no telling.
function isWrittenSince(
  { comments }: Pick<PullThread, "comments">,
  last: string,
  viewer: string | undefined,
): boolean {
  const others = comments.findLastIndex(({ author }) => author !== viewer);

  return comments.slice(Math.max(others, 0)).every(({ id }) => id !== last);
}

// When a thread was last sent, where there's still something to say of that: until it's resolved, or
// has a comment the agent wasn't sent, by someone other than the viewer.
function sentOf(
  { thread }: OnGitHub,
  kept: readonly HandedThread[],
  viewer: string | undefined,
): HandedThread | undefined {
  return thread.isResolved
    ? undefined
    : kept.find((each) => each.thread === thread.id && !isWrittenSince(thread, each.last, viewer));
}

// What a thread's described by, by its ID, that of what's said of the agent it was last sent to: nothing,
// where nothing's said of that.
export function describedBy(
  notes: ReadonlyMap<string, HandedNote>,
  { id }: Pick<PullThread, "id">,
  note: string,
): string | undefined {
  return notes.has(id) ? note : undefined;
}

function noteOf(sent: HandedThread, agent: AgentNow | null | undefined): HandedNote {
  const standing = standingOf(sent, agent);
  const waits = standing === "queued" || standing === "dropped" || standing === "permission";

  return {
    standing,
    says: said[standing](agent?.title ?? sent.title),
    since: waits ? undefined : (sent.ended?.at ?? sent.sent),
    last: sent.last,
  };
}

// What the threads listed say of the agents they were sent to, by their IDs, once the turns that have
// ended are kept, or while they're being sent to one, by what it's called.
function notesOf(
  listed: readonly ListedThread[],
  kept: readonly HandedThread[],
  { agents, sending, reader }: Pick<HandedRead, "agents" | "sending" | "reader">,
): ReadonlyMap<string, HandedNote> {
  return new Map(
    listed.flatMap((each): [string, HandedNote][] => {
      const { id } = each.thread;
      const to = sending.get(id);
      const sent = sentOf(each, kept, reader?.viewer);

      if (to !== undefined) {
        const says = said.sending(to);

        return [[id, { standing: "sending", says, since: undefined, last: lastOf(each.thread) }]];
      }

      return sent === undefined ? [] : [[id, noteOf(sent, agents.get(sent.agent))]];
    }),
  );
}

// Those last sent to agents whose turns on them haven't ended, as far as is kept, of the threads
// listed.
function underWay(
  listed: readonly OnGitHub[],
  kept: readonly HandedThread[],
  viewer: string | undefined,
): HandedThread[] {
  return listed.flatMap((each) => {
    const sent = sentOf(each, kept, viewer);

    return sent === undefined || sent.ended !== undefined ? [] : [sent];
  });
}

// An agent to read, and when it was last sent any of the threads, as what was read before then says
// nothing of them.
interface ToRead {
  agent: string;
  sent: number;
}

// The agents to read, each once, to say how far each has got with the threads listed that it was
// sent, as the viewer, once that's known, has them listed.
export function agentsToRead(
  listed: readonly OnGitHub[],
  kept: readonly HandedThread[],
  viewer: string | undefined,
): ToRead[] {
  const last = new Map<string, number>();

  for (const { agent, sent } of underWay(listed, kept, viewer)) {
    last.set(agent, Math.max(sent, last.get(agent) ?? 0));
  }

  return Array.from(last, ([agent, sent]) => ({ agent, sent }));
}

// The agents, by their IDs, as read in the order they were to be, but for those not read yet.
export function agentsRead(
  toRead: readonly ToRead[],
  read: readonly (AgentNow | null | undefined)[],
): AgentsNow {
  return new Map(
    toRead.flatMap(({ agent }, at) => {
      const now = read[at];

      return now === undefined ? [] : [[agent, now] as const];
    }),
  );
}

// The turns to keep as ended, that agents took on the threads listed, by what they're doing now, so
// that what they do next says nothing of those threads.
function endingsOf({ listed, kept, agents, reader }: Omit<HandedRead, "sending">): HandedChange[] {
  const endings = new Map<string, HandedChange>();

  for (const under of underWay(listed, kept, reader?.viewer)) {
    const { agent, sent } = under;
    const now = agents.get(agent) ?? null;

    if (now !== null) {
      const standing = standingNow(under, now);

      if (standing === "finished" || standing === "failed") {
        endings.set(JSON.stringify([agent, sent]), {
          kind: "ended",
          agent,
          sent,
          title: now.title ?? under.title,
          ended: { at: Date.parse(now.updatedAt), failed: standing === "failed" },
        });
      }
    }
  }

  return [...endings.values()];
}

// Those of the threads listed that an agent still has, or has waiting, as they were sent.
function withAgents(
  listed: readonly OnGitHub[],
  kept: readonly HandedThread[],
  agents: AgentsNow,
  viewer: string | undefined,
): HandedThread[] {
  return underWay(listed, kept, viewer).filter((sent) => {
    const standing = standingOf(sent, agents.get(sent.agent));

    return standing === "queued" || standing === "with" || standing === "permission";
  });
}

// When the first of the threads that an agent still has was sent, in milliseconds since 1970, if any
// has some.
export function withAgentsSince(
  threads: readonly PullThread[],
  kept: readonly HandedThread[],
  agents: AgentsNow,
  viewer: string | undefined,
): number | undefined {
  const listed = threads.map((thread) => ({ thread }));

  return withAgents(listed, kept, agents, viewer)
    .map(({ sent }) => sent)
    .toSorted((one, other) => one - other)
    .at(0);
}

// What of a thread sent there's nothing to send again: that an agent has it, or is being sent it, or
// has finished with it, and nobody but the viewer has written in it since.
const settled = new Set<Standing | undefined>([
  "sending",
  "queued",
  "with",
  "permission",
  "finished",
]);

// What sends the threads that aren't resolved, of those listed: which it sends, whether that's again,
// and what it's called.
export interface SendAll {
  threads: readonly ListedThread[];
  isAgain: boolean;
  label: string;
}

// How the button that sends them looks: as what to do next where they're to be addressed here, on the
// viewer's own pull request, while there are any that no agent has.
export function sendAllLook({ isAgain }: Pick<SendAll, "isAgain">, isOwn: boolean): TextLook {
  return isOwn && !isAgain ? "primary" : "plain";
}

// Whether a thread's done with here, on the viewer's own pull request, and waits for who reviews it: the
// viewer has the last word in it, and there's no agent that was sent it and hasn't finished.
function isAnswered(
  thread: PullThread,
  note: HandedNote | undefined,
  reader: Reader | undefined,
): boolean {
  const isOver = note === undefined || note.standing === "finished";

  return isOver && reader?.isOwn === true && lastSaid(thread)?.author === reader.viewer;
}

// Those that aren't answered, that no agent has, or has had, since someone else last wrote in them, but
// for one that failed at it, or once there's none, all of them again.
function sendAllOf(
  listed: readonly ListedThread[],
  notes: ReadonlyMap<string, HandedNote>,
  reader: Reader | undefined,
): SendAll {
  const open = unresolvedOf(listed).filter(
    ({ thread }) => !isAnswered(thread, notes.get(thread.id), reader),
  );

  const left = open.filter(({ thread }) => !settled.has(notes.get(thread.id)?.standing));

  return left.length === 0
    ? { threads: open, isAgain: true, label: "Send all again" }
    : { threads: left, isAgain: false, label: `Send ${left.length} to agent` };
}

// What's known of the threads listed that agents were sent.
interface HandedRead {
  listed: readonly ListedThread[];
  // As the workspace keeps them, and the agents, as last read.
  kept: readonly HandedThread[];
  agents: AgentsNow;
  // Those being sent, by their IDs, each with what its agent's called.
  sending: ReadonlyMap<string, string>;
  // Who reads the pull request, once it's read.
  reader: Reader | undefined;
}

// What there is to say and do of the threads listed, by the agents they were sent to.
interface Handed {
  // What there is to keep of them.
  endings: HandedChange[];
  notes: ReadonlyMap<string, HandedNote>;
  all: SendAll;
  // Whether an agent still has any.
  isWith: boolean;
}

export function handedOf(read: HandedRead): Handed {
  const { listed, kept, agents, reader } = read;
  const endings = endingsOf(read);
  const notes = notesOf(listed, handedChangedBy(kept, endings), read);

  return {
    endings,
    notes,
    all: sendAllOf(listed, notes, reader),
    isWith: withAgents(listed, kept, agents, reader?.viewer).length > 0,
  };
}
