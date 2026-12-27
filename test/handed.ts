import * as fc from "fast-check";

import type { AgentNow } from "../client/comments";
import type { HandedChange, HandedThread } from "../shared/handed";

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
