import type { Verdict } from "../shared/posting";
import type { PullApart } from "../shared/pull-apart";
import type { ThreadsRead } from "../shared/pull-threads";
import { commitsText } from "./committed-files";
import type { PostableReview } from "./posting";
import { unpushedText } from "./pull-apart";
import { staysSaid } from "./resolved-said";

// What the question asked before a review's posted warns of by: the pull request as last read, and the
// review as it would be posted, with its verdict.
export interface PostFacts {
  read: Pick<ThreadsRead, "state" | "head">;
  verdict: Verdict;
  review: PostableReview;
  // How far the pull request's branch and HEAD, whose files are what's here to read, are apart, so far as
  // it's known.
  apart: PullApart | null | undefined;
}

const states: Record<ThreadsRead["state"], string[]> = {
  open: [],
  merged: ["It's merged already"],
  closed: ["It's closed"],
};

// That the review's of a commit past what's here to read.
function pastRead({ read: { head }, verdict, apart }: PostFacts): string[] {
  if (!apart || apart.behind === 0) {
    return [];
  }

  const does = verdict === "APPROVE" ? "Approves" : "Reviews";

  return [`${does} ${head.slice(0, 7)}, ${commitsText(apart.behind)} newer than what you've read`];
}

function unpushed({ apart }: PostFacts): string[] {
  const said = unpushedText(apart);

  return said === undefined ? [] : [said];
}

function leftOut(left: number): string[] {
  if (left === 0) {
    return [];
  }

  return [
    left === 1
      ? "1 comment can't be posted and stays pending"
      : `${left} comments can't be posted and stay pending`,
  ];
}

// What the question asked before a review's posted says under it, a line for each thing that matters
// then: a review whose warnings change is asked about again.
export function postWarnings(facts: PostFacts): string[] {
  return [
    ...states[facts.read.state],
    ...pastRead(facts),
    ...unpushed(facts),
    ...leftOut(facts.review.left.length),
    ...staysSaid(facts.review.resolving),
  ];
}
