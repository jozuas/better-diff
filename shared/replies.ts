import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { lateOf } from "./late-edits";
import { unfinished } from "./unfinished";

const replyId = z.int().positive();

// The comments of a thread as a reply to it was saved, by GitHub's IDs, where the thread's to be
// resolved once the reply's posted, but not where someone else has written in it since.
export const seenComments = z.array(z.string());

// What a reply answers as it's saved: all that's in its thread then, by the last comment, by GitHub's ID,
// and when that was, in milliseconds since 1970.
const answers = z.object({ last: z.string(), at: z.int() });

const replyTo = z.object({ id: replyId, pullRequest: z.string(), thread: z.string() });

// A reply that's pending, kept until it's posted, and edited or deleted until then: to a thread, by
// GitHub's id, of the pull request with the page, as a workspace's branch can come to have another.
export const reply = replyTo.extend({
  body: z.string(),
  resolves: seenComments.exactOptional(),
  // None where the thread wasn't there to tell, or while it's unfinished.
  answers: answers.exactOptional(),
  unfinished,
  lateOf,
});

export type Reply = z.infer<typeof reply>;

// A change of a workspace's replies, as one of its views makes it, as a review's is.
export const replyChange = z.discriminatedUnion("kind", [
  // A reply made: pending after those made before it, unless one already has its id.
  z.object({ kind: z.literal("add"), reply }),
  // What a reply edited says, whether it resolves its thread from then on, what it answers, and whether
  // it's finished, but only while it says what it said as the edit started. Else the edit's kept as a reply of
  // its own instead, unfinished, to the thread, and with the id, it says, if it does, as a comment's is.
  z.object({
    kind: z.literal("edit"),
    id: replyId,
    body: z.string(),
    said: z.string(),
    resolves: seenComments.exactOptional(),
    answers: answers.exactOptional(),
    instead: replyTo.exactOptional(),
    unfinished,
  }),
  z.object({ kind: z.literal("delete"), id: replyId, said: z.string().exactOptional() }),
]);

export type ReplyChange = z.infer<typeof replyChange>;

const replyWrite = z.object({ write: z.int().positive(), changes: z.array(replyChange) });

// Makes the changes of a view's writes of its workspace's replies, as review.change does of its
// review.
export const replyChangeRpc = defineRpc({
  name: "replies.change",
  input: z.object({ workspace: z.string(), writer: z.string(), writes: z.array(replyWrite) }),
  output: z.object({}),
});
