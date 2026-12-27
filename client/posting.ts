import type { RpcInput } from "@getpaseo/plugin";

import { afterPosted } from "../shared/posted-message";
import type { CommentPlace, postReviewRpc, Posting, Verdict } from "../shared/posting";
import { isLockedOut } from "../shared/pull-threads";
import type { ThreadsRead } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { bodyOf } from "../shared/review";
import { finishedOf } from "../shared/unfinished";
import type { ReviewComment } from "./comments";
import { isStray, toResolveBy } from "./resolves";
import type { ToResolve } from "./resolves";

type PostInput = RpcInput<typeof postReviewRpc>;

// Where each comment pending goes on the pull request, by its id, or null while the pull request's
// commits aren't here.
export type CommentPlaces = ReadonlyMap<number, CommentPlace> | null;

// What of a review can be posted to a pull request, each comment with where it goes, and which of the
// other comments can't be, and of the other replies, as their threads are gone, by their IDs.
export interface PostableReview extends Pick<PostInput, "message"> {
  comments: PostInput["comments"];
  replies: readonly Reply[];
  // The threads those are to resolve once they're posted.
  resolving: readonly ToResolve[];
  left: readonly number[];
  strays: readonly number[];
}

// What's pending: the comments, the replies, and the message they're to go with.
export interface Pending {
  comments: readonly ReviewComment[];
  replies: readonly Reply[];
  message: string;
}

// What of what's pending can be posted to the pull request, as it was last read, by where its comments
// go, of those that are finished: a reply is to a thread of one pull request, and stays pending while the
// branch has another. GitHub refuses a whole review with a reply to a thread it no longer has.
export function postableOf(
  { comments, replies, message }: Pending,
  places: ReadonlyMap<number, CommentPlace>,
  read: Pick<ThreadsRead, "url" | "threads" | "viewer">,
): PostableReview {
  const placed = finishedOf(comments).map((comment) => ({ comment, at: places.get(comment.id) }));
  const ofPull = finishedOf(replies).filter(({ pullRequest }) => pullRequest === read.url);
  const answers = ofPull.filter((reply) => !isStray(reply, read));

  return {
    comments: placed.flatMap(({ comment, at }) =>
      at?.kind === "postable" ? [{ comment, place: at.place }] : [],
    ),
    replies: answers,
    resolving: toResolveBy(answers, read),
    message,
    left: placed.flatMap(({ comment, at }) => (at?.kind === "postable" ? [] : [comment.id])),
    strays: ofPull.filter((reply) => isStray(reply, read)).map(({ id }) => id),
  };
}

// Whether the review has nothing to post: no comment that can be, no reply, and no message.
function isEmpty({ comments, replies, message }: PostableReview): boolean {
  return comments.length === 0 && replies.length === 0 && bodyOf(message) === undefined;
}

// Why the review can't be posted with a verdict: as the pull request takes none, or there's nothing to
// post.
export type Refusal = "locked" | "nothing";

// Why the review can't be posted with the verdict, if it can't: only an approval says anything by itself.
export function refusalOf(
  verdict: Verdict,
  review: PostableReview,
  read: Parameters<typeof isLockedOut>[0],
): Refusal | undefined {
  if (isLockedOut(read)) {
    return "locked";
  }

  return verdict !== "APPROVE" && isEmpty(review) ? "nothing" : undefined;
}

// What came of asking for the review to be posted: an answer, or that none came, as where the host
// can't be reached any more, so that it may have been posted, or be yet, and why.
export type Outcome = Posting | { kind: "lost"; reason: string };

export async function outcomeOf(post: () => Promise<Posting>): Promise<Outcome> {
  try {
    return await post();
  } catch (error) {
    return { kind: "lost", reason: error instanceof Error ? error.message : String(error) };
  }
}

// Whether the review, or one before it, may have been posted though nothing says so, until which is found
// out.
function isUnsettled(outcome: Outcome): boolean {
  return outcome.kind === "stopped" ? outcome.why === "unsettled" : outcome.kind === "lost";
}

// The same, by what the message says now too, as what's just been typed in it may not have reached the
// server as the review was posted.
export function withTyped(
  outcome: Outcome,
  { message: posted }: Pick<PostableReview, "message">,
  message: string,
): Outcome {
  const isUntouched = (afterPosted(message, posted) ?? message) === "";

  return outcome.kind !== "posted" || isUntouched ? outcome : { since: "added", ...outcome };
}

// Whether all of the review was posted, and resolved the threads it was to, with nothing written in its
// message since, so that nothing's left to look over, or to go on with.
function isAllPosted(outcome: Outcome, { left, strays }: PostableReview): boolean {
  return (
    outcome.kind === "posted" &&
    outcome.left.length === 0 &&
    outcome.since === undefined &&
    outcome.unresolved.length === 0 &&
    left.length + strays.length === 0
  );
}

interface Posters {
  // Has it be found out what came of the attempt with the ID, or with none, of the first there is.
  onUnsettled: (attempt: string | null) => void;
  // Has the verdict it was posted with be chosen no longer.
  onPosted: () => void;
  // Closes the review.
  onClose: () => void;
}

// Does what's to be done once an attempt to post the review has ended, and says whether that was all of
// it.
export function endPosting(
  outcome: Outcome,
  { attempt, review }: { attempt: string; review: PostableReview },
  { onUnsettled, onPosted, onClose }: Posters,
): boolean {
  const isOver = isAllPosted(outcome, review);

  if (isUnsettled(outcome)) {
    onUnsettled(outcome.kind === "lost" ? attempt : null);
  }

  if (outcome.kind === "posted") {
    onPosted();
  }

  if (isOver) {
    onClose();
  }

  return isOver;
}

// A new attempt's ID, which no other's is: random digits, as a page that isn't served over HTTPS has no
// randomUUID.
export function attemptId(): string {
  return Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 2 ** 32)
      .toString(16)
      .padStart(8, "0"),
  ).join("");
}
