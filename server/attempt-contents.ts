import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import type { postedSummary, PullPlace } from "../shared/posting";
import { seenComments } from "../shared/replies";
import type { Reply } from "../shared/replies";
import { saidOf } from "../shared/review";
import type { ReviewComment } from "../shared/review";
import type { ViewerReview } from "./github-reviews";
import { attemptOf } from "./review-marker";
import { versionOf } from "./version";

// Something that's posted: a hash of what the workspace keeps of it, by which it's known to still be as
// it was, and one of what GitHub gives of it. Hashes are all it takes, and Paseo sends each client all
// that a workspace keeps.
export const item = z.object({ kept: z.string(), sent: z.string() });

type Item = z.infer<typeof item>;

// The message, and how long it was, which an earlier version of the plugin didn't keep, so that what's typed
// after it since is known from it.
export const sentMessage = item.extend({ length: z.int().exactOptional() });

type SentMessage = z.infer<typeof sentMessage>;

// A thread a reply is to resolve once it's posted, by GitHub's ID, and the comments it had then.
export const toResolve = z.object({ thread: z.string(), seen: seenComments });

type ToResolve = z.infer<typeof toResolve>;

export const replyItems = z.array(item.extend({ resolves: toResolve.exactOptional() }));

type ReplyItem = z.infer<typeof replyItems>[number];

type PostedSummary = z.infer<typeof postedSummary>;

// What an attempt to post a review posts, or of that, what was posted.
export interface Contents {
  comments: readonly Item[];
  replies: readonly ReplyItem[];
  // None where it wasn't posted.
  message: SentMessage | null;
}

export function hashOf(value: ReviewComment | Reply | string | readonly unknown[]): string {
  return versionOf(JSON.stringify(value));
}

// The hash of a comment or a reply that's pending: the same of a comment whichever pull request it's for, so
// that one that's posted is known to be, though it's been moved since, or an earlier version of the plugin
// gave it.
export function hashOfPending(pending: ReviewComment | Reply): string {
  return hashOf("path" in pending ? saidOf(pending) : pending);
}

// The text with its control characters as gh prints them, `^[` for an escape, so that it's the same
// whether or not it's come through gh, and whichever of them that prints so.
function printed(text: string): string {
  return text.replaceAll(/\p{Cc}/gu, (character) => {
    const [code = 0] = Buffer.from(character, "utf16le");

    return `^${String.fromCodePoint((code % 32) + 64)}`;
  });
}

function sentText(body: string): string {
  return hashOf(printed(body));
}

// What there is of it, by which of it there is.
export function summaryOf({
  comments,
  replies,
  message,
}: Contents): Pick<PostedSummary, "comments" | "replies" | "hasMessage"> {
  return {
    comments: comments.length,
    replies: replies.length,
    hasMessage: message !== null && message.sent !== sentText(""),
  };
}

function sentThread(path: string, line: number | null, start: number | null, body: string): string {
  return hashOf([path, line, start, printed(body)]);
}

export function commentItem(comment: ReviewComment, { path, line, start }: PullPlace): Item {
  return {
    kept: hashOfPending(comment),
    sent: sentThread(path, line, start?.line ?? null, comment.body),
  };
}

export function replyItem(reply: Reply): ReplyItem {
  const { thread, body, resolves: seen } = reply;

  return {
    kept: hashOfPending(reply),
    sent: sentText(body),
    ...(seen && { resolves: { thread, seen } }),
  };
}

// The threads the replies are to resolve, each once, by the last reply to it that is.
export function resolvedBy(replies: readonly ReplyItem[]): ToResolve[] {
  const threads = new Map(
    replies.flatMap(({ resolves }) =>
      resolves === undefined ? [] : [[resolves.thread, resolves] as const],
    ),
  );

  return [...threads.values()];
}

// The message, and what the review says for it.
export function messageItem(message: string, said: string): SentMessage {
  return { kept: hashOf(message), sent: sentText(said), length: message.length };
}

// What the message says first that was sent, though more may have been typed after it since: undefined where
// it was changed otherwise.
export function sentStart(message: string, { kept, length }: SentMessage): string | undefined {
  const start = message.slice(0, length);

  return hashOf(start) === kept ? start : undefined;
}

// What GitHub has in a review: its threads, and its replies to others'.
interface Said {
  threads: string[];
  replies: string[];
}

function saidIn({ comments }: ViewerReview): Said {
  return {
    threads: comments
      .filter(({ replyTo }) => replyTo === null)
      .map(({ path, line, start, body }) => sentThread(path, line, start, body)),
    replies: comments.filter(({ replyTo }) => replyTo !== null).map(({ body }) => sentText(body)),
  };
}

function sentOf(items: readonly Item[]): string[] {
  return items.map(({ sent }) => sent);
}

function isSame(one: readonly string[], other: readonly string[]): boolean {
  return isDeepStrictEqual(one.toSorted(), other.toSorted());
}

function isWithin(some: readonly string[], all: readonly string[]): boolean {
  return some.every((each) => all.includes(each));
}

// Whether the pending review has nothing but what the attempt was to put in it, so that nothing else is
// lost with it, as a comment its author wrote in it on GitHub's own page.
export function hasNothingElse(
  review: ViewerReview,
  id: string,
  { comments, replies }: Contents,
): boolean {
  const said = saidIn(review);

  return (
    attemptOf(review.body) === id &&
    isWithin(said.threads, sentOf(comments)) &&
    isWithin(said.replies, sentOf(replies))
  );
}

// Whether the review pends with all that the attempt posts, and nothing else.
export function isReady(
  review: ViewerReview,
  id: string,
  { comments, replies }: Contents,
): boolean {
  const said = saidIn(review);

  return (
    review.state === "PENDING" &&
    attemptOf(review.body) === id &&
    isSame(said.threads, sentOf(comments)) &&
    isSame(said.replies, sentOf(replies))
  );
}

// Whether the review has any thread the attempt was to start.
function hasThreadOf(review: ViewerReview, { comments }: Contents): boolean {
  const { threads } = saidIn(review);

  return comments.some(({ sent }) => threads.includes(sent));
}

// The review of the viewer's that an attempt made, where that stopped before it knew which: the one
// with its mark, or, as whoever comes upon it on GitHub's own page and submits it there can take that
// out, and some of its comments, one posted since on the same commit that has any of its threads. So
// one without comments isn't known where it's lost its mark, but nothing of the attempt's was posted
// with it then, as replies are only added to a review that's known.
export function reviewMadeBy(
  reviews: readonly ViewerReview[],
  id: string,
  attempt: Contents & { commit: string; last: string | null },
): ViewerReview | undefined {
  const last = reviews.findIndex((review) => review.id === attempt.last);
  const since = reviews.slice(last + 1);

  return (
    since.find((review) => attemptOf(review.body) === id) ??
    since.find(
      (review) =>
        review.state !== "PENDING" &&
        review.commit === attempt.commit &&
        hasThreadOf(review, attempt),
    )
  );
}

// What of an attempt was posted with the review, which can have been changed on GitHub's own page.
export function postedIn(
  review: ViewerReview,
  { comments, replies, message }: Contents & { message: SentMessage },
): Contents {
  const said = saidIn(review);

  return {
    comments: comments.filter(({ sent }) => said.threads.includes(sent)),
    replies: replies.filter(({ sent }) => said.replies.includes(sent)),
    message: message.sent === sentText(review.body) ? message : null,
  };
}
