import { z } from "zod";

import { isLeftBehind } from "../shared/aside";
import { attemptKey, attemptsKept } from "../shared/attempts-kept";
import { hash } from "../shared/comparison";
import { keepingReplies, repliesKeptIn } from "../shared/kept-replies";
import type { KeptReplies } from "../shared/kept-replies";
import { keeping, keptIn } from "../shared/kept-review";
import type { Kept, Metadata } from "../shared/kept-review";
import { afterPosted } from "../shared/posted-message";
import { cameOfNone, postedSummary, postedTo, verdict } from "../shared/posting";
import type { Reply } from "../shared/replies";
import { changedBy } from "../shared/review";
import type { Review, ReviewChange, ReviewComment } from "../shared/review";
import {
  hashOf,
  hashOfPending,
  item,
  replyItems,
  resolvedBy,
  sentMessage,
  sentStart,
  summaryOf,
  toResolve,
} from "./attempt-contents";
import type { Contents } from "./attempt-contents";
import { readable } from "./kept";
import { metadataOn } from "./workspace-metadata";
import type { Host, InTurn, MetadataPatch } from "./workspace-metadata";

// How many attempts that posted something a workspace keeps, the latest, and of those that posted nothing.
const postedKept = 16;
const endedKept = 4;

// Set on an attempt until whoever has the workspace's panel open has been told what came of it.
const isUntold = z.literal(true).exactOptional();

// One that has started, and isn't known to be over.
const started = z.object({
  state: z.literal("started"),
  // When, in milliseconds since 1970.
  at: z.int(),
  isUntold,
  pullRequest: postedTo,
  commit: hash,
  verdict: verdict.default("COMMENT"),
  // The last review the viewer had posted to the pull request before it, by GitHub's ID, if any.
  last: z.string().nullable(),
  // The review it made on GitHub, once that's known.
  review: z.string().nullable(),
  comments: z.array(item),
  replies: replyItems,
  message: sentMessage,
});

export type Started = z.infer<typeof started>;

// One that posted something, by what the workspace kept of it, so that where that pends again, as
// where another copy of the plugin set what it had read just before over what's kept since, it isn't
// posted again.
const posted = z.object({
  state: z.literal("posted"),
  at: z.int(),
  isUntold,
  // None in what an earlier version of the plugin kept.
  pullRequest: postedTo.exactOptional(),
  items: z.array(z.string()),
  // The IDs of the comments and the replies that no longer pend as it did, for a client that hears of that
  // late: none in what an earlier version of the plugin kept.
  ids: z.array(z.int()).exactOptional(),
  message: z.string().nullable(),
  // What that comes to, which an earlier version of the plugin didn't keep, or not what came of threads.
  summary: postedSummary
    .extend({
      resolved: postedSummary.shape.resolved.default(0),
      unresolved: postedSummary.shape.unresolved.default([]),
    })
    .nullable()
    .default(null),
  // The threads its replies are to resolve on the host, until it's known what came of that.
  resolves: z
    .object({ host: z.string(), threads: z.array(toResolve) })
    .nullable()
    .default(null),
});

export type Posted = z.infer<typeof posted>;

// One that's over, and posted nothing, for what came of it to be told.
const ended = z.object({
  state: z.literal("ended"),
  at: z.int(),
  isUntold,
  pullRequest: postedTo,
  came: cameOfNone,
});

export type Ended = z.infer<typeof ended>;

const attempt = z.discriminatedUnion("state", [started, posted, ended]);

type Attempt = z.infer<typeof attempt>;

export type Attempts = ReadonlyMap<string, Attempt>;

type Summary = z.infer<typeof postedSummary>;

// The attempts to post its review that a workspace's metadata keeps, by their IDs, or `unreadable`
// where this version of the plugin can't read one, as one a later version kept.
function attemptsIn(metadata: Metadata | undefined): Attempts | "unreadable" {
  const read = z.array(z.tuple([z.string(), attempt])).safeParse(attemptsKept(metadata));

  return read.success ? new Map(read.data) : "unreadable";
}

// Those that have started, and aren't known to be over, each with its ID.
export function startedIn(attempts: Attempts): [string, Started][] {
  return [...attempts].flatMap(([id, each]) => (each.state === "started" ? [[id, each]] : []));
}

// Those that posted replies whose threads are still to be resolved, each with its ID.
export function resolvingIn(attempts: Attempts): [string, Posted][] {
  return [...attempts].flatMap(([id, each]) =>
    each.state === "posted" && each.resolves !== null ? [[id, each]] : [],
  );
}

// Those that say what's been posted, or may be yet, each as it is but for whether it's been told.
export function standingIn(attempts: Attempts): Attempts {
  return new Map(
    [...attempts].flatMap(([id, { isUntold: _isUntold, ...each }]) =>
      each.state === "ended" ? [] : [[id, each]],
    ),
  );
}

// What of a workspace's metadata keeps the attempt.
function keepingAttempt(id: string, now: Attempt): MetadataPatch {
  return { [attemptKey(id)]: now };
}

// What of a workspace's metadata forgets the attempts in the state, but for as many as given, the latest.
function forgetting(attempts: Attempts, state: Attempt["state"], but: number): MetadataPatch {
  const forgotten = [...attempts]
    .filter(([, each]) => each.state === state)
    .toSorted(([, one], [, other]) => other.at - one.at)
    .slice(but);

  return Object.fromEntries(forgotten.map(([id]) => [attemptKey(id), null]));
}

// What a workspace keeps that's posted, and the attempts to.
export interface Postable {
  kept: Kept;
  replies: KeptReplies;
  attempts: Attempts;
}

// Whether any of the attempts posted what the workspace keeps, as it keeps it.
export function isPosted(attempts: Attempts, kept: ReviewComment | Reply): boolean {
  const one = hashOfPending(kept);

  return [...attempts.values()].some((each) => each.state === "posted" && each.items.includes(one));
}

// Whether any of the attempts posted the message with any of what the workspace keeps.
export function isPostedWith(
  attempts: Attempts,
  message: string,
  kept: readonly (ReviewComment | Reply)[],
): boolean {
  const said = hashOf(message);
  const items = new Set(kept.map(hashOfPending));

  return [...attempts.values()].some(
    (each) =>
      each.state === "posted" && each.items.some((one) => items.has(one)) && each.message === said,
  );
}

// What of a review pends.
interface Pending {
  comments: ReviewComment[];
  replies: Reply[];
  message: string;
}

// What pends that none of the attempts posted.
function leftOf(
  { kept: { review }, replies: { replies } }: Pick<Postable, "kept" | "replies">,
  attempts: Attempts,
): Pending {
  const { comments, message } = review;

  return {
    comments: comments.filter((comment) => !isPosted(attempts, comment)),
    replies: replies.filter((reply) => !isPosted(attempts, reply)),
    message: isPostedWith(attempts, message, [...comments, ...replies]) ? "" : message,
  };
}

function keepingLeft({ kept, replies }: Postable, left: Pending): MetadataPatch {
  const { comments, message } = left;

  const review = changedBy({ ...kept.review, comments }, [{ kind: "message", text: message }]);

  return {
    ...keeping({ ...kept, review }),
    ...keepingReplies({ ...replies, replies: left.replies }),
  };
}

// Whether something pends that's been posted, as where another copy of the plugin set what it had read
// before over what's kept since.
export function hasPosted({ kept, replies, attempts }: Postable): boolean {
  const left = leftOf({ kept, replies }, attempts);

  return (
    left.comments.length < kept.review.comments.length ||
    left.replies.length < replies.replies.length
  );
}

// The review's message once an attempt has posted something, and what of that it said until then, if it
// did, and what's been written in it since.
type MessageLeft = Pick<Review, "message" | "posted"> & Pick<Summary, "since">;

function messageLeft(
  { message, messageTo }: Pick<Review, "message" | "messageTo">,
  { pullRequest: { number } }: Started,
  { message: sent }: Contents,
): MessageLeft {
  if (sent === null || isLeftBehind(messageTo, number)) {
    return { message };
  }

  const start = sentStart(message, sent);

  if (start === undefined) {
    return { message, ...(message !== "" && { since: "changed" }) };
  }

  const rest = afterPosted(message, start) ?? message;

  return { message: rest, posted: start, ...(rest !== "" && { since: "added" }) };
}

type Cleared = Posted & { summary: Summary };

// What's kept of an attempt that has posted the contents, whose replies are still to resolve their
// threads, if any are to, with what's been written in the message since.
function postedOf(
  { at, verdict: given, pullRequest }: Started,
  done: Contents,
  since: MessageLeft["since"],
): Cleared {
  const threads = resolvedBy(done.replies);

  return {
    state: "posted",
    at,
    isUntold: true,
    pullRequest,
    items: [...done.comments, ...done.replies].map((each) => each.kept),
    message: done.message?.kept ?? null,
    summary: {
      verdict: given,
      ...summaryOf(done),
      ...(since !== undefined && { since }),
      resolved: 0,
      unresolved: [],
    },
    resolves: threads.length === 0 ? null : { host: pullRequest.host, threads },
  };
}

// The IDs of the comments and the replies that pend, but for those left.
function goneFrom({ kept, replies }: Postable, left: Pending): number[] {
  const pending = new Set([...left.comments, ...left.replies].map(({ id }) => id));

  return [...kept.review.comments, ...replies.replies].flatMap(({ id }) =>
    pending.has(id) ? [] : [id],
  );
}

// The review with the threads that replies posted are to resolve as they were when that was asked, so that
// what's written in them once they are is known to be.
function resolving(review: Review, { resolves }: Posted): Review {
  const threads = resolves?.threads ?? [];

  return changedBy(
    review,
    threads.flatMap(({ thread, seen }): ReviewChange[] => {
      const last = seen.at(-1);

      return last === undefined ? [] : [{ kind: "seen", thread: { thread, last } }];
    }),
  );
}

// What of a workspace's metadata has what an attempt posted no longer pend, nor what any before it did,
// but for what's changed since, and keeps that it's posted, how the threads it's to resolve were, and as
// many of those before it as a workspace keeps. All at once, so that nothing's cleared that isn't known
// to be posted, or the other way round. With what's kept of the attempt itself.
function keepingPosted(
  now: Postable,
  id: string,
  posting: Cleared,
  { message, ...said }: Pick<MessageLeft, "message" | "posted">,
): [MetadataPatch, Cleared] {
  const left = leftOf(now, new Map([...now.attempts, [id, posting]]));
  const own = { ...posting, ids: goneFrom(now, left) };

  const patch = {
    ...forgetting(now.attempts, "posted", postedKept - 1),
    ...keepingLeft(
      {
        ...now,
        kept: { ...now.kept, review: { ...resolving(now.kept.review, own), ...said } },
      },
      { ...left, message },
    ),
    ...keepingAttempt(id, own),
  };

  return [patch, own];
}

// What came of the threads that replies posted were to resolve.
export type Resolved = Pick<Summary, "resolved" | "unresolved">;

// The same, and of the message since.
export type Finished = Resolved & Pick<Summary, "since">;

// What posting a workspace's review reads and keeps on it. Each fails where the host hasn't the
// workspace, or can't be reached, and all but the second where another version of the plugin keeps
// what this one can't read.
export interface PostingOn {
  read: () => Promise<Postable>;
  keep: (id: string, now: Started | Ended) => Promise<void>;
  // Keeps that what came of the attempt with the ID is told, unless it's known to be.
  told: (id: string) => Promise<void>;
  // Has what the attempt posted no longer pend, and gives what's kept of it.
  clear: (id: string, now: Started, posted: Contents) => Promise<Cleared>;
  // Keeps what came of resolving the threads of the replies it posted.
  resolved: (id: string, now: Posted, came: Resolved) => Promise<void>;
  // Has what any of the attempts posted no longer pend.
  clearAll: () => Promise<void>;
}

export function postingOn(host: Host, workspace: string, inTurn: InTurn): PostingOn {
  async function read(): Promise<Postable> {
    const metadata = await metadataOn(host, workspace);

    return {
      kept: readable(keptIn(metadata), "review", workspace),
      replies: readable(repliesKeptIn(metadata), "replies", workspace),
      attempts: readable(attemptsIn(metadata), "attempts to post the review", workspace),
    };
  }

  const { setMetadata } = host.workspaces.ref(workspace);

  return {
    read,
    keep: async (id, now) => {
      await setMetadata(keepingAttempt(id, now));
    },
    told: async (id) => {
      const { attempts } = await read();
      const now = attempts.get(id);

      if (now?.isUntold) {
        const { isUntold: _isUntold, ...told } = now;

        await setMetadata({
          ...forgetting(attempts, "ended", endedKept),
          ...keepingAttempt(id, told),
        });
      }
    },
    clear: async (id, now, done) => {
      const kept = await inTurn(workspace, async () => {
        const pending = await read();
        const { message } = leftOf(pending, pending.attempts);
        const { since, ...left } = messageLeft({ ...pending.kept.review, message }, now, done);
        const [patch, own] = keepingPosted(pending, id, postedOf(now, done, since), left);

        await setMetadata(patch);

        return own;
      });

      return kept;
    },
    resolved: async (id, now, came) => {
      const summary = now.summary && { ...now.summary, ...came };

      await setMetadata(keepingAttempt(id, { ...now, summary, resolves: null }));
    },
    clearAll: async () => {
      await inTurn(workspace, async () => {
        const now = await read();

        await setMetadata(keepingLeft(now, leftOf(now, now.attempts)));
      });
    },
  };
}
