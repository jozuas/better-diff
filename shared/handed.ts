import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// How the turn an agent took on what it was sent ended: when, in milliseconds since 1970, and whether
// it failed.
const ended = z.object({ at: z.int(), failed: z.boolean() });

// A thread of a pull request, by GitHub's ID, as it was last sent to an agent, or to one that it was sent
// to before that, and still has it.
export const handedThread = z.object({
  thread: z.string(),
  // The agent, by its ID, and what it was called.
  agent: z.string(),
  title: z.string(),
  // When it was sent, in milliseconds since 1970.
  sent: z.int(),
  // The ID of the thread's last comment then, as one after it is news the agent hasn't heard.
  last: z.string(),
  // The version of its file here then, as worktree.versions gives it, where that could be read, to tell
  // whether it's changed since.
  version: z.string().exactOptional(),
  // When the agent had last been sent anything before, by the host's clock, in milliseconds since
  // 1970, or 0 where it hadn't, and whether this waited for a turn to end: it has got this once
  // it's been sent something since. Null for an agent started with this, which has it from the
  // start, as the host doesn't say that it was sent anything until it's sent more.
  after: z.int().nullable(),
  queued: z.boolean(),
  ended: ended.exactOptional(),
});

export type HandedThread = z.infer<typeof handedThread>;

// A change of the threads a workspace's agents were sent, as one of its views makes it, as a review's
// is.
export const handedChange = z.discriminatedUnion("kind", [
  // Threads sent, each in place of when it was sent to that agent before, or to any whose turn on it has
  // ended.
  z.object({ kind: z.literal("handed"), threads: z.array(handedThread) }),
  // The turn ended that the agent took on what it was sent then, with what it's called now. The first
  // view to see it says so, and stands.
  z.object({
    kind: z.literal("ended"),
    agent: z.string(),
    sent: z.int(),
    title: z.string(),
    ended,
  }),
]);

export type HandedChange = z.infer<typeof handedChange>;

const handedWrite = z.object({ write: z.int().positive(), changes: z.array(handedChange) });

// Makes the changes of a view's writes of the threads its workspace's agents were sent, as
// review.change does of its review.
export const handedChangeRpc = defineRpc({
  name: "handed.change",
  input: z.object({ workspace: z.string(), writer: z.string(), writes: z.array(handedWrite) }),
  output: z.object({}),
});
