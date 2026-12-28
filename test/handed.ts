import * as fc from "fast-check";

import type { AgentNow } from "../client/comments";
import { handedOf } from "../client/handed";
import type { AgentNote, HandedNote } from "../client/handed";
import { listedThreads } from "../client/pull-threads";
import type { Reader } from "../client/thread-turns";
import type { HandedChange, HandedThread } from "../shared/handed";
import { pullThread } from "./pull-threads";

// The first thread, sent to an agent at rest that had been sent nothing before, but for what's given.
export function handedOne(given: Partial<HandedThread> = {}): HandedThread {
  return {
    thread: "t1",
    agent: "a1",
    title: "Docs pass",
    sent: 1000,
    last: "c1",
    after: 0,
    queued: false,
    ...given,
  };
}

// An agent at rest, sent something, and changed last, at the times, in milliseconds since 1970, but
// for what's given.
export function agentNow({
  heard,
  changed = 0,
  ...given
}: Partial<AgentNow> & { heard?: number; changed?: number } = {}): AgentNow {
  return {
    status: "idle",
    pendingPermissions: [],
    title: "Docs pass",
    updatedAt: new Date(changed).toISOString(),
    lastUserMessageAt: heard === undefined ? null : new Date(heard).toISOString(),
    ...given,
  };
}

// What a thread says of an agent that has it, since it was sent with its first comment the last, but for
// what's given.
export function handedNote(given: Partial<HandedNote> = {}): HandedNote {
  return {
    agent: "a1",
    standing: "with",
    says: { before: "With ", title: "Docs pass", after: "" },
    since: undefined,
    others: [],
    last: "c1",
    sent: 1000,
    ...given,
  };
}

// What a thread says of an agent it was sent to before the last, by its ID, but for what's given.
export function otherNote(agent: string, given: Partial<HandedNote> = {}): AgentNote {
  const { standing, says } = handedNote(given);

  return { agent, standing, says };
}

// What a thread says of an agent called that, that's stuck at it, but for what's given.
export function stuckNote(
  standing: "permission" | "failed",
  title: string,
  given: Partial<HandedNote> = {},
): HandedNote {
  const after = standing === "failed" ? " failed" : " needs permission";

  return handedNote({ standing, says: { before: "", title, after }, ...given });
}

// Three threads, the last of them resolved.
export const listed = listedThreads(
  [pullThread(), pullThread({ id: "t2" }), pullThread({ id: "t3", isResolved: true })],
  new Map(),
);

const none: ReadonlyMap<string, string> = new Map();

// Who reads them, on someone else's pull request, though they wrote what's in them.
export const reader: Reader = { viewer: "ada", isOwn: false };

// What's known of the threads, once they were sent as kept, by the agents as last read, by their IDs.
export function known(
  kept: readonly HandedThread[],
  agents: Record<string, AgentNow | null> = {},
  sending = none,
): ReturnType<typeof handedOf> {
  return handedOf({
    listed,
    kept,
    agents: new Map(Object.entries(agents)),
    sending,
    replies: [],
    replying: undefined,
    reader,
  });
}

// The same, of the first thread, sent as given, by its agent as last read, if it has been.
export function knownOf(
  given: Partial<HandedThread> = {},
  agent?: AgentNow | null,
): ReturnType<typeof known> {
  return known([handedOne(given)], agent === undefined ? {} : { a1: agent });
}

// Few of each, so that changes are often of the same thread, or of what was sent at once.
const agent = fc.constantFrom("a1", "a2");

const sent = fc.integer({ min: 1, max: 3 });

const title = fc.constantFrom("Docs pass", "Löschen");

const ended = fc.record(
  { at: fc.integer({ min: 1, max: 9 }), failed: fc.boolean() },
  { noNullPrototype: true },
);

const handed: fc.Arbitrary<HandedThread> = fc.record(
  {
    thread: fc.constantFrom("t1", "t2", "t3"),
    agent,
    title,
    sent,
    last: fc.constantFrom("c1", "c2"),
    after: fc.option(fc.nat(3)),
    queued: fc.boolean(),
  },
  { noNullPrototype: true },
);

// Any change of the threads a workspace's agents were sent, as a view makes it.
export const handedChanges: fc.Arbitrary<HandedChange> = fc.oneof(
  fc.record(
    {
      kind: fc.constant("handed" as const),
      threads: fc.uniqueArray(handed, {
        selector: ({ thread }) => thread,
        minLength: 1,
        maxLength: 3,
      }),
    },
    { noNullPrototype: true },
  ),
  fc.record(
    { kind: fc.constant("ended" as const), agent, sent, title, ended },
    { noNullPrototype: true },
  ),
);
