import type { GitHubFailure } from "../shared/github";
import type { LastReviewed } from "../shared/last-reviewed";
import { ownReview } from "../shared/own-review";
import type { PullRequest } from "../shared/pull-request";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import type { ReviewStart } from "../shared/snapshots";
import { onGitHub } from "./pull-queries";
import { isReading } from "./pull-said";
import { did } from "./reviewers";

// A review that what's changed since can go from: one sent to an agent, or threads that were, or one of
// the viewer's on GitHub, by what it says of the pull request.
export interface ReviewMade {
  how: "review" | "threads" | PullReview["verdict"];
  // When it was sent, or submitted, in milliseconds since 1970.
  at: number;
  // What was reviewed.
  start: ReviewStart;
}

// The pull request of the branch checked out, as far as it's known: which it is, if it has one, once
// it's been asked for, and what's been read of it, or why it couldn't be.
export interface PullKnown {
  asked: PullRequest | null | undefined;
  read: ThreadsRead | undefined;
  failure: GitHubFailure | undefined;
}

// Whether the branch may have a pull request on GitHub that's yet to be read.
export function isAwaited({ asked, ...known }: PullKnown): boolean {
  return (asked === undefined || onGitHub(asked) !== undefined) && isReading(known);
}

// The reviews, in the order what's changed since goes from them, where it can be read: the last first,
// but while an agent has threads, sent at `since`, the last made by then, and then the first made after
// it, so that as much as can be of what's done with them is among the changes.
function inTurn(reviews: readonly ReviewMade[], since = Number.POSITIVE_INFINITY): ReviewMade[] {
  const firstFirst = reviews.toSorted((one, other) => one.at - other.at);
  const byThen = firstFirst.filter(({ at }) => at <= since);

  return [...byThen.toReversed(), ...firstFirst.filter((review) => !byThen.includes(review))];
}

function sentToAgent(reviewed: LastReviewed): ReviewMade[] {
  return reviewed === "none"
    ? []
    : [{ how: reviewed.of ?? "review", at: reviewed.sent, start: { tree: reviewed.tree } }];
}

function postedToGitHub(read: PullKnown["read"]): ReviewMade[] {
  if (read === undefined) {
    return [];
  }

  const posted = ownReview(read);

  return posted === undefined
    ? []
    : [
        {
          how: posted.verdict,
          at: posted.submitted,
          start: {
            review: posted.id,
            commit: posted.commit,
            base: read.base,
            head: read.head,
          },
        },
      ];
}

// The reviews what's changed since can go from, in the order it does, once they're known: the last sent
// to an agent, or threads that were after it, and the viewer's last on GitHub, once the pull request's
// read, if it can be. Where something was sent to an agent, that's gone from until then, but once the
// pull request turns out to be someone else's, only the viewer's review is: an agent's asked about the
// code there, and it's the author who changes it. By when the first of the threads that an agent still
// has was sent, if any has some.
export function reviewsMade(
  reviewed: LastReviewed | undefined,
  pull: PullKnown,
  withAgents?: number,
): ReviewMade[] | undefined {
  if (reviewed === undefined || (reviewed === "none" && isAwaited(pull))) {
    return undefined;
  }

  const sent = pull.read?.isOwn === false ? [] : sentToAgent(reviewed);

  return inTurn([...sent, ...postedToGitHub(pull.read)], withAgents);
}

// What tells reviews apart, though the pull request's base moves on.
export function reviewsKey(reviews: readonly ReviewMade[] | undefined): string {
  return JSON.stringify(reviews?.map(({ how, at }) => [how, at]));
}

// Which review it is, as the bar over what's changed since says it.
export function sinceWhich(how: ReviewMade["how"]): string {
  return how === "review" || how === "threads" ? `Since the ${how} sent` : `Since you ${did[how]}`;
}

// What the last of them is called, where the changes since are: a review, or threads sent to an agent.
export function lastCalled(how: ReviewMade["how"] | undefined): string {
  return how === "threads" ? "last sent" : "last review";
}
