import type { PullReview, ThreadsRead } from "../shared/pull-threads";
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

const states: Record<ThreadsRead["state"], readonly string[]> = {
  open: [],
  merged: ["Merged"],
  closed: ["Closed"],
};

// Whether changes are requested, or it's approved, by someone other than the viewer, or by them too.
function decided(reviews: readonly PullReview[], viewer: string): string[] {
  const others = reviews.filter(({ author }) => author !== viewer);

  if (others.some(({ verdict }) => verdict === "changesRequested")) {
    return ["Changes requested"];
  }

  return others.some(({ verdict }) => verdict === "approved") ? ["Approved"] : [];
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

function plain(said: readonly string[]): StandingPart[] {
  return said.map((each) => ({ said: each, since: undefined, isWarning: false }));
}

// What the pull request stands at, as the bar under the diff says it, each part only while it's so,
// with its threads as they're listed, and the one with focus, by its ID: none without a pull request,
// and until it's read, that it's being read, or why it can't be.
export function standingOf(
  { pullRequest, read, failure }: Pick<PullRead, "pullRequest" | "read" | "failure">,
  threads: readonly ListedThread[],
  focused?: string,
): StandingPart[] {
  if (pullRequest === undefined) {
    return [];
  }

  const wrong =
    failure === undefined
      ? []
      : [
          {
            said: failureSaid(pullRequest, failure).said,
            since: undefined,
            isWarning: true,
          },
        ];

  if (read === undefined) {
    return wrong.length === 0
      ? plain([readingSaid(pullRequest)])
      : [...plain([`#${pullRequest.number}`]), ...wrong];
  }

  const { viewer, state, isDraft, reviews } = read;
  const verdicts = standing(reviews);
  const waiting = threads.filter(({ thread }) => isWaiting(thread, read)).length;

  return [
    ...plain([`#${pullRequest.number}`]),
    ...wrong,
    ...plain([
      ...states[state],
      ...(isDraft && state === "open" ? ["Draft"] : []),
      ...decided(verdicts, viewer),
    ]),
    ...ownVerdict(verdicts, viewer),
    ...plain([
      ...(waiting === 0 ? [] : [`${waiting} waiting for you`]),
      ...threadsSaid(threads, focused),
    ]),
  ];
}

// The same, as it's read aloud.
export function standingLabel(parts: readonly StandingPart[]): string {
  return parts.map(({ said }) => said).join(", ");
}
