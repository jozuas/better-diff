import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import { isLockedOut } from "../shared/pull-threads";
import type { ThreadsRead } from "../shared/pull-threads";
import { postableOf } from "./posting";
import type { CommentPlaces, Pending, PostableReview } from "./posting";
import { checkingSaid } from "./posting-progress";
import type { SettledNow } from "./posting-queries";
import type { ReviewNotice } from "./posting-told";
import { failureSaid } from "./pull-said";

type Named = Pick<PullRequest, "number" | "host">;

// What's known of whether a review can be posted to the pull request, as its threads were read.
interface Readiness extends SettledNow {
  pullRequest: Named;
  read: Pick<
    ThreadsRead,
    "pending" | "unfetched" | "url" | "isLocked" | "canWrite" | "isOwn" | "threads" | "viewer"
  >;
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

function notHere(number: number, unfetched: string | null): PostState {
  const said = `Nothing can be posted until the commits of pull request #${number} are here.`;

  return unfetched === null
    ? stopped(said, { retries: true })
    : stopped(`${said} They couldn't be fetched.`, { reason: unfetched, retries: true });
}

// What keeps a review from being posted to the pull request until it's read: that it's being found out
// whether an earlier try was, or else why it couldn't be read, if it couldn't.
export function unreadState(
  pullRequest: Named,
  failure: GitHubFailure | undefined,
  { settled, unchecked }: SettledNow,
): PostState {
  if (settled === "checking") {
    return { kind: "stopped", notice: checkingSaid(pullRequest, unchecked) };
  }

  return failure === undefined
    ? finding
    : stopped(`${failureSaid(pullRequest, failure).said}, so nothing can be posted.`, {
        ...(failure.kind === "unauthorized" && { url: failure.url }),
        retries: true,
      });
}

// What of what's pending can be posted to the pull request: none of it while the viewer has a review
// pending on GitHub, which has but one for each person, while an earlier try isn't settled, as it may
// have been posted, or while it isn't known where the comments go, as without its commits.
export function postStateOf(
  { pullRequest, read, settled, unchecked, places, unplaced }: Readiness,
  pending: Pending,
): PostState {
  const { number } = pullRequest;

  if (read.pending !== null) {
    return stopped(
      `You have a review pending on pull request #${number} on GitHub. Submit or discard it there before you post another.`,
      { url: read.pending },
    );
  }

  if (settled === "checking") {
    return { kind: "stopped", notice: checkingSaid(pullRequest, unchecked) };
  }

  // Of someone else's, the verdicts say so.
  if (isLockedOut(read) && read.isOwn) {
    return stopped(`The conversation is locked, so nothing can be posted to #${number}.`);
  }

  if (settled === "unasked") {
    return stopped(
      "Couldn't find out what came of the last review posted, so nothing can be posted yet. Better Diff is trying again.",
    );
  }

  if (places === null) {
    return notHere(number, read.unfetched);
  }

  if (unplaced !== undefined) {
    return stopped(
      `Couldn't find where the comments go on pull request #${number}, so nothing can be posted.`,
      { reason: unplaced, retries: true },
    );
  }

  return settled === "asking" || places === undefined
    ? finding
    : { kind: "ready", review: postableOf(pending, places, read) };
}

// What the review says at its top: what came of the last try to send it to an agent, or to post it, over
// what keeps it from being posted, if something does, which says what's so only until GitHub's read again.
export function noticesOf(state: PostState, last: ReviewNotice | undefined): ReviewNotice[] {
  const stops = state.kind === "stopped" ? [state.notice] : [];
  const says = last !== undefined && (stops.length === 0 || last.isUntilRead !== true);

  return says ? [last, ...stops] : stops;
}
