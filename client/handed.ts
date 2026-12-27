import { createContext } from "react";

import type { HandedChange, HandedThread } from "../shared/handed";
import { handedChangedBy } from "../shared/kept-handed";
import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import type { TextLook } from "./actions";
import type { AgentSaid } from "./agent-said";
import { answeredIn, isAnsweredSince } from "./answered";
import type { Answered } from "./answered";
import { stateOf } from "./comments";
import type { AgentNow } from "./comments";
import { heardAt, isAtWork } from "./feedback";
import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { isWaiting, isWrittenSince, lastOf } from "./thread-turns";
import type { Reader } from "./thread-turns";

// The threads the workspace's agents were sent, as it keeps them, and what changes them.
export interface KeptHanded {
  threads: readonly HandedThread[];
  onChange: (...changes: HandedChange[]) => void;
}

// The panel's, and none outside it.
// Stryker disable next-line ObjectLiteral,ArrayDeclaration: what shows threads shows in the panel, which gives its own.
export const KeptHandedContext = createContext<KeptHanded>({ threads: [], onChange: () => {} });

// How far an agent has got with a thread it was sent: it has it waiting for another turn to end, or has
// it, or whichever of those turns it's taking goes no further without permission, its turn on it ended,
// or failed, or it has neither it nor a turn it could wait for, as once what waits is dropped, or the
// host no longer has the agent, so there's no telling.
type Got = "queued" | "with" | "permission" | "finished" | "failed" | "dropped" | "unknown";

// The same, or that it's being sent it.
type Standing = "sending" | Got;

// Agents as last read, by their IDs: null for one the host no longer has.
export type AgentsNow = ReadonlyMap<string, AgentNow | null>;

// Whether the agent has what it was sent, as last read: once the host says it was sent something
// after what it had been before, or from the start, for one started with it.
function hasIt({ after }: HandedThread, agent: AgentNow): boolean {
  return after === null || heardAt(agent) > after;
}

// How far the agent has got with what it was sent, by what it's doing. By when it has it, it's taking
// a turn, so that one that then isn't has ended it.
function standingNow(sent: HandedThread, agent: AgentNow): Got {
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
function standingOf(sent: HandedThread, agent: AgentNow | null | undefined): Got {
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

// What a thread says of the agent it was sent to, before and after what it's called.
const around: Record<Got, Omit<AgentSaid, "title">> = {
  queued: { before: "Queued for ", after: "" },
  with: { before: "With ", after: "" },
  permission: { before: "", after: " needs permission" },
  finished: { before: "", after: " finished" },
  failed: { before: "", after: " failed" },
  dropped: { before: "Not started by ", after: "" },
  unknown: { before: "Sent to ", after: "" },
};

// How far an agent has got with a thread, and what the thread says of it, and its ID, where there's an
// agent to open: there's none while it's being sent it, or once the host no longer has it.
export interface AgentNote {
  agent: string | undefined;
  standing: Standing;
  says: AgentSaid;
}

// What a thread says of the agent it was last sent to, and since when that's so, in milliseconds
// since 1970, where it's told how long ago that was, and of those it was sent to before that, and that
// still have it.
export interface HandedNote extends AgentNote {
  since: number | undefined;
  others: readonly AgentNote[];
  // The thread's last comment as it was sent, by its ID, and when that was, in milliseconds since 1970.
  last: string;
  sent: number;
}

// Whether an agent goes no further with a thread by itself, as it needs permission, or failed.
export function isStuck({ standing }: Pick<HandedNote, "standing">): boolean {
  return standing === "permission" || standing === "failed";
}

// How far an agent has got with a thread while it still has it, or has it waiting.
const having = new Set<Standing>(["queued", "with", "permission"]);

// What a thread says of each agent that still has it.
export function stillHaving(note: HandedNote | undefined): AgentNote[] {
  return note === undefined
    ? []
    : [note, ...note.others].filter(({ standing }) => having.has(standing));
}

// A thread, wherever it is here.
type OnGitHub = Pick<ListedThread, "thread">;

// The times a thread was sent that are kept, the last the last, where there's still something to say of
// them: until it's resolved.
export function sendingsOf({ thread }: OnGitHub, kept: readonly HandedThread[]): HandedThread[] {
  return thread.isResolved ? [] : kept.filter((each) => each.thread === thread.id);
}

// What a thread says of the agents it was sent to before the last, that still have it.
function othersOf(before: readonly HandedThread[], agents: AgentsNow): AgentNote[] {
  const each = before.map((sent): AgentNote => {
    const agent = agents.get(sent.agent);
    const standing = standingOf(sent, agent);
    const { after } = standing === "permission" ? around.permission : { after: " still has it" };

    return {
      agent: sent.agent,
      standing,
      says: { before: "", title: agent?.title ?? sent.title, after },
    };
  });

  return each.filter(({ standing }) => having.has(standing));
}

function noteOf(sent: HandedThread, others: AgentNote[], agents: AgentsNow): HandedNote {
  const agent = agents.get(sent.agent);
  const standing = standingOf(sent, agent);
  const waits = standing === "queued" || standing === "dropped" || standing === "permission";

  return {
    agent: agent === null ? undefined : sent.agent,
    standing,
    says: { ...around[standing], title: agent?.title ?? sent.title },
    since: waits ? undefined : (sent.ended?.at ?? sent.sent),
    others,
    last: sent.last,
    sent: sent.sent,
  };
}

// What the threads listed say of the agents they were sent to, by their IDs, once the turns that have
// ended are kept, or while they're being sent to one, by what it's called.
function notesOf(
  listed: readonly ListedThread[],
  kept: readonly HandedThread[],
  { agents, sending }: Pick<HandedRead, "agents" | "sending">,
): ReadonlyMap<string, HandedNote> {
  return new Map(
    listed.flatMap((each): [string, HandedNote][] => {
      const { id } = each.thread;
      const to = sending.get(id);
      const sendings = sendingsOf(each, kept);
      const sent = sendings.at(-1);

      if (to !== undefined) {
        const says = { before: "Sending to ", title: `${to}…`, after: "" };
        const now = { agent: undefined, says, since: undefined, others: [], sent: Infinity };

        return [[id, { ...now, standing: "sending", last: lastOf(each.thread) }]];
      }

      return sent === undefined
        ? []
        : [[id, noteOf(sent, othersOf(sendings.slice(0, -1), agents), agents)]];
    }),
  );
}

// The times the threads listed were sent to agents whose turns on them haven't ended, as far as is kept.
function underWay(listed: readonly OnGitHub[], kept: readonly HandedThread[]): HandedThread[] {
  return listed.flatMap((each) =>
    sendingsOf(each, kept).filter(({ ended }) => ended === undefined),
  );
}

// An agent to read, and when it was last sent any of the threads, as what was read before then says
// nothing of them.
interface ToRead {
  agent: string;
  sent: number;
}

// The agents to read, each once, to say how far each has got with the threads listed that it was sent.
export function agentsToRead(listed: readonly OnGitHub[], kept: readonly HandedThread[]): ToRead[] {
  const last = new Map<string, number>();

  for (const { agent, sent } of underWay(listed, kept)) {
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
function endingsOf({
  listed,
  kept,
  agents,
}: Pick<HandedRead, "listed" | "kept" | "agents">): HandedChange[] {
  const endings = new Map<string, HandedChange>();

  for (const under of underWay(listed, kept)) {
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

// Those of the threads listed that agents still have, or have waiting, as each was sent them.
function withAgents(
  listed: readonly OnGitHub[],
  kept: readonly HandedThread[],
  agents: AgentsNow,
): HandedThread[] {
  return underWay(listed, kept).filter((sent) =>
    having.has(standingOf(sent, agents.get(sent.agent))),
  );
}

// When the first of the threads that an agent still has was sent, in milliseconds since 1970, if any
// has some.
export function withAgentsSince(
  threads: readonly PullThread[],
  kept: readonly HandedThread[],
  agents: AgentsNow,
): number | undefined {
  const listed = threads.map((thread) => ({ thread }));

  return withAgents(listed, kept, agents)
    .map(({ sent }) => sent)
    .toSorted((one, other) => one - other)
    .at(0);
}

// The versions the files of the threads read were as they were last sent, by the threads' IDs, where
// they're known, and the agents' turns on them have ended, while there's something to say of those.
export function versionsSent(
  read: Pick<ThreadsRead, "threads"> | undefined,
  kept: readonly HandedThread[],
): ReadonlyMap<string, string> {
  return new Map(
    read?.threads.flatMap((thread) => {
      const sent = sendingsOf({ thread }, kept).at(-1);

      return sent?.ended === undefined || sent.version === undefined
        ? []
        : [[thread.id, sent.version] as const];
    }),
  );
}

// Whether an agent still has a thread, by what it says of those it was sent to, or is being sent it.
function isInHand(note: HandedNote): boolean {
  return note.standing === "sending" || stillHaving(note).length > 0;
}

// Whether there's nothing in a thread to send an agent, by what it says of those it was sent to: one still
// has it, or the last has finished with it, and nobody but the viewer has written in it since.
function isSent(
  { thread }: OnGitHub,
  { notes }: Pick<Handed, "notes">,
  viewer: string | undefined,
): boolean {
  const note = notes.get(thread.id);

  return (
    note !== undefined &&
    (isInHand(note) || (note.standing === "finished" && !isWrittenSince(thread, note.last, viewer)))
  );
}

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
// viewer has the last word in it, on GitHub or pending, no agent still has it, and the one it was last sent
// to has finished with it, or has stopped at it without, and they've written in it since.
function isSettled(
  thread: PullThread,
  { notes, answered }: Pick<Handed, "notes" | "answered">,
  reader: Reader | undefined,
): boolean {
  if (reader?.isOwn !== true || (isWaiting(thread, reader) && !answered.has(thread.id))) {
    return false;
  }

  const note = notes.get(thread.id);

  return (
    note === undefined ||
    (!isInHand(note) &&
      (note.standing === "finished" ||
        isAnsweredSince(thread, note, { viewer: reader.viewer, answered })))
  );
}

// Those that aren't answered, that no agent has, or has finished with since someone else last wrote in
// them, or once there's none, all of them again.
function sendAllOf(
  listed: readonly ListedThread[],
  handed: Pick<Handed, "notes" | "answered">,
  reader: Reader | undefined,
): SendAll {
  const open = unresolvedOf(listed).filter(({ thread }) => !isSettled(thread, handed, reader));
  const left = open.filter((each) => !isSent(each, handed, reader?.viewer));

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
  // The replies pending to them, or to others.
  replies: readonly Reply[];
  // Who reads the pull request, once it's read.
  reader: Reader | undefined;
}

// What there is to say and do of the threads listed, by the agents they were sent to.
interface Handed {
  // What there is to keep of them.
  endings: HandedChange[];
  notes: ReadonlyMap<string, HandedNote>;
  answered: Answered;
  all: SendAll;
  // Whether an agent still has any.
  isWith: boolean;
}

export function handedOf(read: HandedRead): Handed {
  const { listed, kept, agents, replies, reader } = read;
  const endings = endingsOf(read);
  const notes = notesOf(listed, handedChangedBy(kept, endings), read);
  const threads = listed.map(({ thread }) => thread);
  const answered = reader === undefined ? new Map() : answeredIn(threads, replies, reader.viewer);

  return {
    endings,
    notes,
    answered,
    all: sendAllOf(listed, { notes, answered }, reader),
    isWith: withAgents(listed, kept, agents).length > 0,
  };
}
