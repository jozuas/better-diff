import type { Came, Unposted, Verdict } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import type { ReviewComment } from "./comments";
import { messageCalled, sinceSaid } from "./message-since";
import type { Outcome, PostableReview, Refusal } from "./posting";
import type { Told } from "./posting-told";
import { unresolvedSaid, withThreads } from "./resolved-said";
import { counted, listed, pendingAre } from "./review-text";
import type { Unfinished } from "./unfinished";
import { needsSaid } from "./unfinished";
import { same, toPull, unpostedSaid } from "./unposted-said";
import type { Named } from "./unposted-said";

// What a review has: how many comments and replies, and what its message is called, if it has one.
interface Contents {
  comments: number;
  replies: number;
  message: string | undefined;
}

// The same, one after another: nothing where it has none of them.
function contentsOf({ comments, replies, message }: Contents): string {
  return listed([
    ...counted(comments, "comment", "comments"),
    ...counted(replies, "reply", "replies"),
    ...(message === undefined ? [] : [message]),
  ]);
}

// What follows a verdict, of what's posted with it.
function withContents(contents: string): string {
  return contents === "" ? "" : ` with ${contents}`;
}

// What a verdict's called where it's chosen, what the button that posts the review with it says, and
// the one that confirms it, and what's asked before, and said after, of the pull request, by what the
// review has.
interface VerdictWords {
  label: string;
  button: string;
  confirm: string;
  asks: (to: string, contents: string) => string;
  did: (contents: string, to?: string) => string;
}

const verdicts: Record<Verdict, VerdictWords> = {
  COMMENT: {
    label: "Comment",
    button: "Post comment\u2026",
    confirm: "Post",
    asks: (to, contents) => `Post ${contents} to ${to}`,
    did: (contents, to) => `Posted ${contents}${to === undefined ? "" : ` to ${to}`}`,
  },
  APPROVE: {
    label: "Approve",
    button: "Approve\u2026",
    confirm: "Approve",
    asks: (to, contents) => `Approve ${to}${withContents(contents)}`,
    did: (contents, to) => `Approved${to === undefined ? "" : ` ${to}`}${withContents(contents)}`,
  },
  REQUEST_CHANGES: {
    label: "Request changes",
    button: "Request changes\u2026",
    confirm: "Request changes",
    asks: (to, contents) => `Request changes to ${to}${withContents(contents)}`,
    did: (contents, to) =>
      `Requested changes${to === undefined ? "" : ` to ${to}`}${withContents(contents)}`,
  },
};

export function verdictLabel(verdict: Verdict): string {
  return verdicts[verdict].label;
}

// What the review says of a verdict it can't be posted with, by how many comments it has, none of which
// can be then, and by what isn't finished.
export function refusalSaid(refusal: Refusal, comments: number, unfinished: Unfinished): string {
  if (refusal === "locked") {
    return "The conversation is locked";
  }

  if (comments === 0) {
    return needsSaid(unfinished);
  }

  return comments === 1
    ? "The comment can't be posted: it says why"
    : `None of the ${comments} comments can be posted: each says why`;
}

// What the button that asks to post the review says: the verdict, where it takes one, or where it goes.
export function postLabel({ number }: Pick<Named, "number">, verdict: Verdict | undefined): string {
  return verdict === undefined ? `Post to #${number}\u2026` : verdicts[verdict].button;
}

// What the button that confirms it says.
export function confirmLabel(verdict: Verdict): string {
  return verdicts[verdict].confirm;
}

// What the button says that posts the replies alone, and the message, where that goes with them.
export function repliesAlone(replies: number, message: string): string {
  const those = replies === 1 ? "Only the reply" : `Only the ${replies} replies`;

  return bodyOf(message) === undefined ? those : `${those} and the message`;
}

// What's asked before the review's posted: what's posted, where, how many threads that resolves, and who
// as, as everyone sees it.
export function postQuestion(
  verdict: Verdict,
  { comments, replies, resolving, message }: PostableReview,
  { repository, number }: Pick<PullRequest, "repository" | "number">,
  viewer: string,
): string {
  const contents = contentsOf({
    comments: comments.length,
    replies: replies.length,
    message: bodyOf(message) === undefined ? undefined : "the message",
  });

  const resolves = resolving.filter(({ by }) => by === undefined).length;
  const asks = verdicts[verdict].asks(`${repository} #${number}`, contents);

  return `${asks}${withThreads("resolve", resolves)}, as ${viewer}?`;
}

// What's posted, and with what, the branch the pull request was into as it was last read, and whether a
// review was sent to an agent while it was being posted.
export interface Posted {
  pullRequest: Named;
  verdict: Verdict;
  review: PostableReview;
  into: string;
  isSent: boolean;
}

function postedSaid(
  { pullRequest, verdict, review }: Posted,
  {
    comments,
    replies,
    left,
    since,
    resolved,
    unresolved,
    url,
  }: Extract<Outcome, { kind: "posted" }>,
): Told {
  const message = messageCalled(bodyOf(review.message) !== undefined, since);
  const contents = contentsOf({ comments, replies, message });
  const { did } = verdicts[verdict];
  const pending = [review.left.length + left.length, review.strays.length] as const;
  const threads = withThreads("resolved", resolved);
  const stay = unresolvedSaid(unresolved, pullRequest);

  return {
    severity: pending[0] + pending[1] + stay.length === 0 ? "done" : "warning",
    said: [
      `${did(contents)}${threads}.`,
      ...sinceSaid(since, "here"),
      ...pendingAre(
        ...pending,
        "is still pending: it says why below.",
        "are still pending: each says why below.",
      ),
      ...stay,
    ].join(" "),
    toast: [
      `${did(contents, toPull(pullRequest))}${threads}.`,
      ...sinceSaid(since, "in the review"),
      ...pendingAre(
        ...pending,
        "is still pending: the review says why.",
        "are still pending: the review says why.",
      ),
      ...stay,
    ].join(" "),
    url,
    left: review.left,
    strays: review.strays,
    unresolved: unresolved.map(({ thread }) => thread),
  };
}

// What's said once posting a review is over: what was posted, and how many of its comments weren't, or
// why it wasn't, and what to do about it. Nothing where it isn't known whether it was, which the review
// says for as long as it's being found out.
export function toldOf(outcome: Outcome, posted: Posted): Told | undefined {
  if (outcome.kind === "lost") {
    return undefined;
  }

  if (outcome.kind === "posted") {
    return postedSaid(posted, outcome);
  }

  const comments = posted.review.comments.map(({ comment }) => comment);

  return unpostedSaid(outcome, { ...posted, comments });
}

function lowered(said: string): string {
  return said.slice(0, 1).toLowerCase() + said.slice(1);
}

// What's said where nothing got to the pull request, and why, as it's said of a review that's just been
// tried to be posted, where that's known, by the comments that still pend: but not what's read again, as
// that GitHub's signed out of, which can be otherwise by now.
function nothingSaid(
  why: Unposted | undefined,
  pullRequest: Named,
  comments: readonly ReviewComment[],
): Told {
  const said = `Your review didn't get to ${toPull(pullRequest)}`;
  const told = why && unpostedSaid(why, { pullRequest, comments });

  return told === undefined || told.isUntilRead === true
    ? {
        severity: "warning",
        said: "It didn't get there, and nothing was posted.",
        toast: `${said}, and nothing was posted.`,
      }
    : { ...told, toast: `${said}. ${told.toast}` };
}

// What's said once it's known what came of a try that nobody was told of, as GitHub didn't answer, or
// Paseo was reloaded: what got there, or that nothing did, or where that isn't known either, that it's
// over. Nothing of one that's another's to say.
export function cameSaid(
  came: Came | null,
  pullRequest: Named,
  comments: readonly ReviewComment[],
): Told | undefined {
  const to = toPull(pullRequest);

  if (came === null) {
    return same("warning", "It's settled: what's still pending here wasn't posted.");
  }

  if (came.kind === "nothing") {
    return nothingSaid(came.why, pullRequest, comments);
  }

  if (came.kind === "another") {
    return undefined;
  }

  const { hasMessage, since, verdict, resolved, unresolved } = came;
  const message = messageCalled(hasMessage, since);
  const contents = contentsOf({ comments: came.comments, replies: came.replies, message });
  const did = `${lowered(verdicts[verdict].did(contents))}${withThreads("resolved", resolved)}`;
  const stay = unresolvedSaid(unresolved, pullRequest);

  return {
    severity: stay.length === 0 ? "done" : "warning",
    said: [`It got there: ${did}.`, ...sinceSaid(since, "here"), ...stay].join(" "),
    toast: [
      `Your review got to ${to}: ${did}.`,
      ...sinceSaid(since, "in the review"),
      ...stay,
    ].join(" "),
    unresolved: unresolved.map(({ thread }) => thread),
  };
}
