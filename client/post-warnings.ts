import type { Verdict } from "../shared/posting";
import type { PullApart } from "../shared/pull-apart";
import type { ThreadsRead } from "../shared/pull-threads";
import type { Addressee } from "../shared/review";
import { misaddressed } from "./addressee-said";
import { commitsText } from "./committed-files";
import { lateNote } from "./late";
import type { PostableReview } from "./posting";
import { uncommittedText, unpushedText } from "./pull-apart";
import type { ListedThread } from "./pull-threads";
import { onlyHereSaid, staysSaid } from "./resolved-said";
import { pendingAre } from "./review-text";
import { unfinishedNote } from "./unfinished";
import type { Unfinished } from "./unfinished";

// What the question asked before a review's posted warns of by: the pull request as last read, and the
// review as it would be posted, with its verdict.
export interface PostFacts {
  read: Pick<ThreadsRead, "state" | "head" | "isOwn">;
  verdict: Verdict;
  review: PostableReview;
  // How far the pull request's branch and HEAD, whose files are what's here to read, are apart, so far as
  // it's known.
  apart: PullApart | null | undefined;
  // How many files' changes here aren't committed.
  uncommitted: number;
  // Its number, and whom the message was written to, while it says something.
  number: number;
  messageTo: Addressee | undefined;
  // The numbers of the pull requests that the review lists something else for, which isn't posted.
  listedFor: readonly string[];
  // What's not finished, and so not posted.
  unfinished: Unfinished;
  // Whether the review lists a message that came late, which isn't posted either.
  hasLate: boolean;
  // Where its threads are here.
  threads: readonly Pick<ListedThread, "thread" | "place" | "target" | "path">[];
}

const states: Record<ThreadsRead["state"], string[]> = {
  open: [],
  merged: ["It's merged already"],
  closed: ["It's closed"],
};

// That the review's of another commit than what's here to read, by how the one became the other: by
// commits since, or by their being rewritten on either side.
function notRead({ read: { head }, verdict, apart }: PostFacts): string[] {
  const does = `${verdict === "APPROVE" ? "Approves" : "Reviews"} ${head.slice(0, 7)}`;

  if (apart?.rewritten !== undefined) {
    return [
      apart.rewritten === "here"
        ? `${does}: what you've rewritten since isn't pushed yet`
        : `${does}, rewritten on GitHub since what you've read`,
    ];
  }

  return !apart || apart.behind === 0
    ? []
    : [`${does}, ${commitsText(apart.behind)} newer than what you've read`];
}

function unpushed({ apart }: PostFacts): string[] {
  const said = unpushedText(apart);

  return said === undefined ? [] : [said];
}

// What's only here, where nobody else sees it: on the viewer's own pull request, how many files aren't
// committed, and which of the threads they answer are changed, or on someone else's, of those they resolve.
function onlyHere({ read: { isOwn }, uncommitted, review, threads }: PostFacts): string[] {
  const files = isOwn ? uncommittedText(uncommitted) : undefined;
  const answered = isOwn ? review.replies : review.resolving;

  return [...(files === undefined ? [] : [files]), ...onlyHereSaid(answered, threads)];
}

// What the question asked before a review's posted says under it, a line for each thing that matters
// then: a review whose warnings change is asked about again.
export function postWarnings(facts: PostFacts): string[] {
  return [
    ...states[facts.read.state],
    ...misaddressed(facts.messageTo, facts.number),
    ...notRead(facts),
    ...unpushed(facts),
    ...onlyHere(facts),
    ...pendingAre(
      facts.review.left.length,
      facts.review.strays.length,
      "can't be posted and stays pending",
      "can't be posted and stay pending",
    ),
    ...facts.listedFor.map((number) => `What's listed for #${number} isn't part of it`),
    ...unfinishedNote(facts.unfinished),
    ...lateNote(facts.hasLate),
    ...staysSaid(facts.review.resolving),
  ];
}
