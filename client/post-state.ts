import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import { postableOf } from "./posting";
import type { CommentPlaces, Pending, PostableReview } from "./posting";
import type { Settled } from "./posting-queries";
import { checking } from "./posting-said";
import { isStill } from "./posting-told";
import type { ReviewNotice, ReviewNow } from "./posting-told";
import { failureSaid } from "./pull-said";

type Named = Pick<PullRequest, "number" | "host">;

// What's known of whether a review can be posted to the pull request, as its threads were read.
interface Readiness {
  pullRequest: Named;
  read: Pick<
    ThreadsRead,
    "pending" | "unfetched" | "url" | "isLocked" | "isOwn" | "threads" | "viewer"
  >;
  settled: Settled;
  // Where the comments go, undefined until it's known, and why it couldn't be read, if it couldn't.
  places: CommentPlaces | undefined;
  unplaced: string | undefined;
}

// What of the review can be posted, or what keeps any of it from being, which the review says, or that
// what's to be known first isn't yet.
export type PostState =
  | { kind: "ready"; review: PostableReview }
  | { kind: "stopped"; notice: ReviewNotice }
  | { kind: "finding" };

export const finding: PostState = { kind: "finding" };

function stopped(said: string, given: Partial<ReviewNotice> = {}): PostState {
  return { kind: "stopped", notice: { severity: "warning", said, ...given } };
}

function notHere(number: number, unfetched: string | null): string {
  const said = `Nothing can be posted until the commits of pull request #${number} are here`;

  return unfetched === null ? `${said}.` : `${said}. They couldn't be fetched: ${unfetched}`;
}

// What keeps a review from being posted to the pull request until it's read: why it couldn't be, if it
// couldn't.
export function unreadState(pullRequest: Named, failure: GitHubFailure | undefined): PostState {
  return failure === undefined
    ? finding
    : stopped(`${failureSaid(pullRequest, failure).said}, so nothing can be posted.`, {
        retries: true,
      });
}

// What of what's pending can be posted to the pull request: none of it while the viewer has a review
// pending on GitHub, which has but one for each person, while an earlier try isn't settled, as it may
// have been posted, or while it isn't known where the comments go, as without its commits.
export function postStateOf(
  { pullRequest: { number }, read, settled, places, unplaced }: Readiness,
  pending: Pending,
): PostState {
  if (read.pending !== null) {
    return stopped(
      `You have a review pending on pull request #${number} on GitHub. Submit or discard it there before you post another.`,
      { url: read.pending },
    );
  }

  if (settled === "checking") {
    return { kind: "stopped", notice: checking };
  }

  // Of someone else's, the verdicts say so.
  if (read.isLocked && read.isOwn) {
    return stopped(`The conversation is locked, so nothing can be posted to #${number}.`);
  }

  if (settled === "unasked") {
    return stopped(
      "Couldn't find out what came of the last review posted, so nothing can be posted yet. Better Diff is trying again.",
    );
  }

  if (places === null) {
    return stopped(notHere(number, read.unfetched), { retries: true });
  }

  if (unplaced !== undefined) {
    return stopped(
      `Couldn't find where the comments go on pull request #${number}, so nothing can be posted: ${unplaced}`,
      { retries: true },
    );
  }

  return settled === "asking" || places === undefined
    ? finding
    : { kind: "ready", review: postableOf(pending, places, read) };
}

// What the review says at its top: what came of the last try to send it to an agent, or to post it, for as
// long as that's so, unless something keeps it from being posted, which is said then.
export function noticesOf(
  state: PostState,
  last: ReviewNotice | undefined,
  now: ReviewNow,
): ReviewNotice[] {
  const stops = state.kind === "stopped" ? [state.notice] : [];

  const says =
    last !== undefined && isStill(last, now) && (stops.length === 0 || last.isOfAgent === true);

  return says ? [last, ...stops] : stops;
}
