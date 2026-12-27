import type { PullApart } from "../shared/pull-apart";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import { behindSaid } from "./pull-apart";
import type { PullRead } from "./pull-context";
import { failureSaid, readingSaid } from "./pull-said";
import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { verdictSaid } from "./reviewers";
import { isHidden, isWaiting } from "./thread-turns";
import { standing } from "./verdicts";

// A part of what the bar under the diff says the pull request stands at, with since when, in
// milliseconds since 1970, where that's told too, and whether it's something wrong.
export interface StandingPart {
  said: string;
  since: number | undefined;
  isWarning: boolean;
}

// What's become of the pull request: that it's merged or closed, or still a draft, if it's any of those.
export function becomeOf({
  state,
  isDraft,
}: Pick<ThreadsRead, "state" | "isDraft">): string | undefined {
  if (state === "open") {
    return isDraft ? "Draft" : undefined;
  }

  return state === "merged" ? "Merged" : "Closed";
}

// What the reviews come to: that changes are requested, or else that it's approved, if it is.
export function decided(reviews: readonly PullReview[]): string | undefined {
  if (reviews.some(({ verdict }) => verdict === "changesRequested")) {
    return "Changes requested";
  }

  return reviews.some(({ verdict }) => verdict === "approved") ? "Approved" : undefined;
}

// The viewer's own verdict, once they've given one.
function ownVerdict(reviews: readonly PullReview[], viewer: string): StandingPart[] {
  return reviews.flatMap((review) => {
    if (review.author !== viewer || review.verdict === "commented") {
      return [];
    }

    const { who, said } = verdictSaid(review, viewer);

    return [{ said: `${who} ${said}`, since: review.submitted, isWarning: false }];
  });
}

// Which of the unresolved threads has focus, if one does, or how many are unresolved, or once none is,
// that they're resolved.
function threadsSaid(threads: readonly ListedThread[], focused?: string): string[] {
  const unresolved = unresolvedOf(threads);
  const at = unresolved.findIndex(({ thread }) => thread.id === focused);

  if (at !== -1) {
    return [`${at + 1} of ${unresolved.length} unresolved`];
  }

  if (unresolved.length > 0) {
    return [`${unresolved.length} unresolved`];
  }

  const resolved = threads.filter(({ thread }) => !isHidden(thread)).length;

  if (resolved === 0) {
    return [];
  }

  return [resolved === 1 ? "1 thread resolved" : `All ${resolved} threads resolved`];
}

function parts(said: readonly (string | undefined)[], isWarning: boolean): StandingPart[] {
  return said.flatMap((each) =>
    each === undefined ? [] : [{ said: each, since: undefined, isWarning }],
  );
}

function plain(said: readonly (string | undefined)[]): StandingPart[] {
  return parts(said, false);
}

// What the pull request stands at, as the bar under the diff says it, each part only while it's so,
// with its threads as they're listed, how far its commits and those here are apart, and the thread with
// focus, by its ID: none without a pull request, and until it's read, that it's being read, or why it
// can't be. What's wrong comes first, so that it isn't what's cut where there's no room.
export function standingOf(
  { pullRequest, read, failure }: Pick<PullRead, "pullRequest" | "read" | "failure">,
  threads: readonly ListedThread[],
  apart: PullApart | null | undefined,
  focused?: string,
): StandingPart[] {
  if (pullRequest === undefined) {
    return [];
  }

  const wrong = parts([failure && failureSaid(pullRequest, failure).said], true);

  if (read === undefined) {
    return wrong.length === 0
      ? plain([readingSaid(pullRequest)])
      : [...plain([`#${pullRequest.number}`]), ...wrong];
  }

  const { viewer, reviews } = read;
  const verdicts = standing(reviews);
  const waiting = threads.filter(({ thread }) => isWaiting(thread, read)).length;

  return [
    ...plain([`#${pullRequest.number}`]),
    ...wrong,
    ...parts([behindSaid(apart)], true),
    ...plain([
      becomeOf(read),
      // By others than the viewer, whose own verdict comes after.
      decided(verdicts.filter(({ author }) => author !== viewer)),
    ]),
    ...ownVerdict(verdicts, viewer),
    ...plain([
      ...(waiting === 0 ? [] : [`${waiting} waiting for you`]),
      ...threadsSaid(threads, focused),
    ]),
  ];
}

// The same, as it's read aloud.
export function standingLabel(standsAt: readonly StandingPart[]): string {
  return standsAt.map(({ said }) => said).join(", ");
}
