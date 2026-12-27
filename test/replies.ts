import * as fc from "fast-check";

import type { Reply, ReplyChange } from "../shared/replies";
import { commentBody, unfinished } from "./comments";

const page = "https://github.com/octo/sample/pull/12";

// A reply to the first thread, but for what's given.
export function replyOf(given: Partial<Reply> = {}): Reply {
  return { id: 1, pullRequest: page, thread: "t1", body: "Done.", ...given };
}

// Few, so that changes are often of the same reply, and say what it said, as another one may too.
const id = fc.integer({ min: 1, max: 4 });

const body = fc.oneof(fc.constantFrom("Done.", "Why?"), commentBody);

// The comments a thread has as a reply that resolves it is saved.
const resolves = fc.uniqueArray(fc.constantFrom("c1", "c2", "c3"));

// What it answers, as it's saved.
const answers = fc.record(
  { last: fc.constantFrom("c1", "c2", "c3"), at: fc.nat(9) },
  { noNullPrototype: true },
);

const reply: fc.Arbitrary<Reply> = fc.record(
  {
    id,
    pullRequest: fc.constantFrom(page, "https://github.com/octo/sample/pull/13"),
    thread: fc.constantFrom("t1", "t2"),
    body,
    resolves,
    answers,
    unfinished,
  },
  { noNullPrototype: true, requiredKeys: ["id", "pullRequest", "thread", "body"] },
);

// Any change of a workspace's replies, as a view makes it.
export const replyChange: fc.Arbitrary<ReplyChange> = fc.oneof(
  fc.record({ kind: fc.constant("add" as const), reply }, { noNullPrototype: true }),
  fc.record(
    {
      kind: fc.constant("edit" as const),
      id,
      body,
      said: body,
      resolves,
      answers,
      unfinished,
    },
    { noNullPrototype: true, requiredKeys: ["kind", "id", "body", "said"] },
  ),
  fc.record(
    { kind: fc.constant("delete" as const), id, said: body },
    { requiredKeys: ["kind", "id"], noNullPrototype: true },
  ),
);
