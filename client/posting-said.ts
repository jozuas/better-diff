import type { GitHubFailure } from "../shared/github";
import type { Came, Verdict } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import type { Addressee } from "../shared/review";
import { messageCalled, sinceSaid } from "./message-since";
import type { Outcome, PostableReview, Refusal } from "./posting";
import type { Severity, Told } from "./posting-told";
import { failureSaid, troubleSaid } from "./pull-said";
import { unresolvedSaid, withThreads } from "./resolved-said";
import { counted, listed, pendingAre } from "./review-text";
import { whereSaid } from "./thread-listing";
import type { Unfinished } from "./unfinished";
import { needsSaid } from "./unfinished";

type Named = Pick<PullRequest, "number" | "host">;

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

function toPull({ number }: Pick<Named, "number">): string {
  return `pull request #${number}`;
}

type Stopped = Extract<Outcome, { kind: "stopped" }>["why"];

// Why nothing was posted, where something stopped it, and what to do about it.
const stops: Record<Exclude<Stopped, "unsettled">, (to: string, isSent: boolean) => string> = {
  pending: (to) =>
    `Nothing was posted, as you have a review pending on ${to} on GitHub. Submit or discard it there first.`,
  elsewhere: () =>
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review, or has.",
  missing: (to) =>
    `Nothing was posted, as the commits of ${to} aren't here, and couldn't be fetched. Try again once GitHub can be reached.`,
  changed: (to) =>
    `Nothing was posted, as ${to}, or the files here, changed meanwhile. Look at where the comments go now, and post them again.`,
  edited: (_to, isSent) =>
    isSent
      ? "Nothing was posted, as the review was sent to an agent meanwhile."
      : "Nothing was posted, as the review was changed meanwhile. Look it over, and post it again.",
  tooFast: () =>
    "GitHub is limiting how fast you post. Nothing was posted: try again in a few minutes.",
};

// What's posted, and with what, the branch the pull request was into as it was last read, and whether a
// review was sent to an agent while it was being posted.
export interface Posted {
  pullRequest: Named;
  verdict: Verdict;
  review: PostableReview;
  into: string;
  isSent: boolean;
}

function same(severity: Severity, said: string): Told {
  return { severity, said, toast: said };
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

// What GitHub says of a thread it no longer has, as one deleted since the pull request was read.
const threadGone = /\bcould not resolve to a node\b.*'PRRT_/iu;

// What GitHub says of a comment's line, or its file, that it has no place for, though git does.
const lineRefused = /\b(?:line|path) could not be resolved/iu;

// Why the review wasn't posted, where GitHub refused it, by the reason that gives, and where that's a
// comment's line, whose that is, which is known of one alone, or a thread's that's gone, what to do.
function refusedSaid(reason: string, { review: { comments }, into }: Posted): Told {
  if (threadGone.test(reason)) {
    return same(
      "error",
      "Nothing was posted, as a thread you reply to was deleted meanwhile. The rest can be posted again.",
    );
  }

  if (!lineRefused.test(reason)) {
    const said = "Nothing was posted, as GitHub refused the review";

    return { severity: "error", said: `${said}.`, toast: `${said}: ${reason}`, reason };
  }

  const [only, ...others] = comments;

  const said =
    only === undefined || others.length > 0
      ? "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted: delete the one it may be, or send the review to an agent instead."
      : `GitHub refused the comment's line, ${whereSaid({ target: only.comment, path: only.comment.path })}. Nothing was posted.`;

  return { ...same("error", said), into };
}

// What to do for a review to be posted, where GitHub couldn't be asked to.
const unasked: Record<
  "missing" | "signedOut" | "unauthorized",
  (to: string, host: string) => string
> = {
  missing: (to) => `Nothing was posted. Install GitHub's CLI, \`gh\`, to post to ${to}.`,
  signedOut: (to, host) =>
    `Nothing was posted. Sign in with \`gh auth login --hostname ${host}\` to post to ${to}.`,
  unauthorized: (to) =>
    `Nothing was posted. Authorize your sign-in to GitHub for this organization to post to ${to}.`,
};

// What stopped the review from being posted, but where an earlier one isn't settled, which the review says
// for as long as it isn't.
function stoppedSaid(
  { why, url }: Extract<Outcome, { kind: "stopped" }>,
  { pullRequest, isSent }: Posted,
): Told | undefined {
  return why === "unsettled"
    ? undefined
    : {
        ...same("warning", stops[why](toPull(pullRequest), isSent)),
        url: url ?? undefined,
        isUntilRead: why === "pending",
      };
}

// What's said where GitHub couldn't be asked to post a review, or couldn't do it.
function failedSaid(
  failure: Exclude<GitHubFailure, { kind: "refused" }>,
  pullRequest: Named,
): Told {
  return "reason" in failure
    ? {
        ...same("error", `Nothing was posted: ${troubleSaid(failure)}.`),
        reason: failure.reason,
      }
    : {
        ...same("error", unasked[failure.kind](toPull(pullRequest), pullRequest.host)),
        ...(failure.kind === "unauthorized" && { url: failure.url }),
        isUntilRead: true,
      };
}

// What's said, until the pull request's read again, where it couldn't be read as it's to be asked whether to
// post a review to it: it couldn't be posted either.
export function unreadSaid(failure: GitHubFailure, pullRequest: Named): Told {
  const told =
    failure.kind === "refused"
      ? {
          ...same("error", `Nothing was posted: ${failureSaid(pullRequest, failure).said}.`),
          reason: failure.reason,
        }
      : failedSaid(failure, pullRequest);

  return { ...told, isUntilRead: true };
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

  if (outcome.kind === "stopped") {
    return stoppedSaid(outcome, posted);
  }

  return outcome.kind === "refused"
    ? refusedSaid(outcome.reason, posted)
    : failedSaid(outcome, posted.pullRequest);
}

function lowered(said: string): string {
  return said.slice(0, 1).toLowerCase() + said.slice(1);
}

// What's said once it's known what came of a try GitHub didn't answer: what got there, or that nothing
// did, or where that isn't known either, that it's over.
export function cameSaid(came: Came | null, pullRequest: Named): Told {
  const to = toPull(pullRequest);

  if (came === null) {
    return same("warning", "It's settled: what's still pending here wasn't posted.");
  }

  if (came.kind === "nothing") {
    return {
      severity: "warning",
      said: "It didn't get there, and nothing was posted.",
      toast: `Your review didn't get to ${to}, and nothing was posted.`,
    };
  }

  const { comments, replies, hasMessage, since, verdict, resolved, unresolved } = came;
  const message = messageCalled(hasMessage, since);
  const contents = contentsOf({ comments, replies, message });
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

// Whom the review's message is for, what its box is called, and what that says while it's empty.
export interface MessageText {
  to: string;
  label: string;
  hint: string;
}

// Whom the review's message is for, where that's known.
function addresseeSaid(to: Addressee): string {
  return to === "agent" ? "an agent" : `#${to}`;
}

// What's said with the box for the review's message, by whom it's for, once that's known: the pull
// request, or an agent, which is asked the prompt where the message is left empty.
export function messageText(to: Addressee | undefined, prompt: string): MessageText {
  if (to === undefined || to === "agent") {
    return { to: "To an agent", label: "Message for the agent", hint: prompt };
  }

  const label = `Message for ${toPull({ number: to })}`;

  return { to: `To ${addresseeSaid(to)}`, label, hint: label };
}

// That the review goes to one with a message written to another, if that's so.
export function misaddressed(messageTo: Addressee | undefined, to: Addressee): string[] {
  return messageTo === undefined || messageTo === to
    ? []
    : [`With your message to ${addresseeSaid(messageTo)}`];
}
