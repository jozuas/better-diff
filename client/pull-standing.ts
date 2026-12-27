import type { PullApart } from "../shared/pull-apart";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import { behindSaid } from "./pull-apart";
import type { PullRead } from "./pull-context";
import { failureSaid, readingSaid } from "./pull-said";
import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { verdictSaid } from "./reviewers";
import { isHidden } from "./thread-turns";
import { standing } from "./verdicts";
import { stuckOn, turnOn, turnsOf, turnsOn } from "./whose-turn";
import type { Turns } from "./whose-turn";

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

// How many threads are unresolved, those that wait for the viewer and those agents have apart, given
// whether any of those is counted before.
function othersSaid(count: number, isAfter: boolean): string[] {
  if (count === 0) {
    return [];
  }

  return isAfter
    ? [`${count} ${count === 1 ? "other" : "others"} unresolved`]
    : [`${count} unresolved`];
}

// Which of the unresolved threads has focus, if one does, or how many are, those counted before apart,
// given whether any is, or once none's unresolved, that they're resolved.
function unresolvedSaid(
  threads: readonly ListedThread[],
  turns: Turns,
  { focused, isAfter }: { focused: string | undefined; isAfter: boolean },
): string[] {
  const unresolved = unresolvedOf(threads);
  const at = unresolved.findIndex(({ thread }) => thread.id === focused);

  if (at !== -1) {
    return [`${at + 1} of ${unresolved.length} unresolved`];
  }

  if (unresolved.length > 0) {
    return othersSaid(
      unresolved.filter(({ thread }) => turnOn(thread, turns) === "other").length,
      isAfter,
    );
  }

  const resolved = threads.filter(({ thread }) => !isHidden(thread)).length;

  if (resolved === 0) {
    return [];
  }

  return [resolved === 1 ? "1 thread resolved" : `All ${resolved} threads resolved`];
}

// How many of the threads wait for the viewer, how many agents have, and what's said of the others.
function threadsSaid(
  threads: readonly ListedThread[],
  turns: Turns,
  focused: string | undefined,
): string[] {
  const { waiting, withAgents } = turnsOn(threads, turns);

  return [
    ...(waiting === 0 ? [] : [`${waiting} waiting for you`]),
    ...(withAgents === 0 ? [] : [`${withAgents} with ${withAgents === 1 ? "an agent" : "agents"}`]),
    ...unresolvedSaid(threads, turns, { focused, isAfter: waiting + withAgents > 0 }),
  ];
}

function parts(said: readonly (string | undefined)[], isWarning: boolean): StandingPart[] {
  return said.flatMap((each) =>
    each === undefined ? [] : [{ said: each, since: undefined, isWarning }],
  );
}

function warnings(said: readonly (string | undefined)[]): StandingPart[] {
  return parts(said, true);
}

function plain(said: readonly (string | undefined)[]): StandingPart[] {
  return parts(said, false);
}

// What else than the pull request as it's read tells what it stands at: how far its commits and those here
// are apart, and its threads, as they're listed, with what each says of the agent it was last sent to, by
// its ID, and the one with focus, by its own.
interface StandingBy extends Pick<Turns, "notes"> {
  apart: PullApart | null | undefined;
  listed: readonly ListedThread[];
  focused: string | undefined;
}

// What the pull request stands at, as the bar under the diff says it, each part only while it's so, and
// the first the most urgent, as the last are cut short where there's no room: none without a pull
// request, and until it's read, that it's being read, or why it can't be.
export function standingOf(
  { pullRequest, read, failure }: Pick<PullRead, "pullRequest" | "read" | "failure">,
  { apart, listed, notes, focused }: StandingBy,
): StandingPart[] {
  if (pullRequest === undefined) {
    return [];
  }

  const wrong = failure && failureSaid(pullRequest, failure).said;

  if (read === undefined) {
    return wrong === undefined
      ? plain([readingSaid(pullRequest)])
      : [...plain([`#${pullRequest.number}`]), ...warnings([wrong])];
  }

  const { viewer, reviews } = read;
  const verdicts = standing(reviews);

  return [
    ...plain([`#${pullRequest.number}`]),
    ...warnings([wrong, behindSaid(apart), ...stuckOn(listed, notes)]),
    ...plain([
      becomeOf(read),
      ...threadsSaid(listed, turnsOf(read, notes), focused),
      // By others than the viewer, whose own verdict comes after.
      decided(verdicts.filter(({ author }) => author !== viewer)),
    ]),
    ...ownVerdict(verdicts, viewer),
  ];
}

// The same, as it's read aloud.
export function standingLabel(standsAt: readonly StandingPart[]): string {
  return standsAt.map(({ said }) => said).join(", ");
}
