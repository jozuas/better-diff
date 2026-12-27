import type { Came, CommentPlace, Unpostable, Verdict } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import type { Outcome, PostableReview, Refusal } from "./posting";
import type { Settled } from "./posting-queries";
import type { ReviewNotice, Severity, Told } from "./posting-told";
import { unresolvedSaid, withThreads } from "./resolved-said";

type Named = Pick<PullRequest, "number" | "host">;

// Why a comment can't be posted, as what to do about it, where there's something: nothing of one whose
// line is gone, as the review says so where its line would be.
const reasons: Record<Unpostable, string | undefined> = {
  gone: undefined,
  unread: "Its diffs couldn't be read, so it can't be posted",
  uncommitted: "Commit and push its line to post it",
  unpushed: "Push its line to post it",
  changed: "Its line was changed on GitHub: pull to post it",
  notInBase: "The pull request's base doesn't have its line",
  outside: "GitHub takes comments only within three lines of a change",
  posted: "It's posted already",
};

// What the review says under a comment of where it goes on the pull request: why it can't be posted, or
// that it's posted on the last of its lines alone, or nothing where it goes on all of them, or that's
// not known.
export function placeNote(at: CommentPlace | undefined): string | undefined {
  if (at?.kind === "not") {
    return reasons[at.why];
  }

  return at === undefined || at.isWhole ? undefined : "Goes on the last of its lines alone";
}

// How many there are of what, as "1 reply" or "3 replies": none of none.
function counted(count: number, one: string, several: string): string[] {
  return count === 0 ? [] : [`${count} ${count === 1 ? one : several}`];
}

// What a review has: how many comments and replies, and what its message is called, if it has one.
interface Contents {
  comments: number;
  replies: number;
  message: string | undefined;
}

// The same, as "3 comments, 1 reply and the message": nothing where it has none of them.
function contentsOf({ comments, replies, message }: Contents): string {
  const parts = [
    ...counted(comments, "comment", "comments"),
    ...counted(replies, "reply", "replies"),
    ...(message === undefined ? [] : [message]),
  ];

  const last = parts.pop() ?? "";

  return parts.length === 0 ? last : `${parts.join(", ")} and ${last}`;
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

// What the review says beside the verdicts of one it can't be posted with.
export function refusalSaid(refusal: Refusal): string {
  return refusal === "locked" ? "The conversation is locked" : "Needs a comment or a message";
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
const stops: Record<Exclude<Stopped, "unsettled">, (to: string) => string> = {
  pending: (to) =>
    `Nothing was posted, as you have a review pending on ${to} on GitHub. Submit or discard it there first.`,
  elsewhere: () =>
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review.",
  missing: (to) =>
    `Nothing was posted, as the commits of ${to} aren't here, and couldn't be fetched. Try again once GitHub can be reached.`,
  changed: (to) =>
    `Nothing was posted, as ${to}, or the files here, changed meanwhile. Look at where the comments go now, and post them again.`,
  tooFast: () =>
    "GitHub is limiting how fast you post. Nothing was posted: try again in a few minutes.",
};

// What's posted, and with what.
export interface Posted {
  pullRequest: Named;
  verdict: Verdict;
  review: PostableReview;
}

function same(severity: Severity, said: string): Told {
  return { severity, said, toast: said };
}

// How many comments a try left pending, if any, and what says why.
function leftSaid(left: number, why: string): string[] {
  return counted(left, "comment is", "comments are").map(
    (said) => `${said} still pending: ${why}.`,
  );
}

function postedSaid(
  { pullRequest, verdict, review }: Posted,
  { comments, replies, left, resolved, unresolved, url }: Extract<Outcome, { kind: "posted" }>,
): Told {
  const message = bodyOf(review.message) === undefined ? undefined : "your message";
  const contents = contentsOf({ comments, replies, message });
  const { did } = verdicts[verdict];
  const pending = review.left.length + left.length;
  const threads = withThreads("resolved", resolved);
  const stay = unresolvedSaid(unresolved, pullRequest);

  return {
    severity: pending + stay.length === 0 ? "done" : "warning",
    said: [
      `${did(contents)}${threads}.`,
      ...leftSaid(pending, pending === 1 ? "it says why below" : "each says why below"),
      ...stay,
    ].join(" "),
    toast: [
      `${did(contents, toPull(pullRequest))}${threads}.`,
      ...leftSaid(pending, "the review says why"),
      ...stay,
    ].join(" "),
    url,
    left: pending,
    unresolved: unresolved.map(({ thread }) => thread),
  };
}

// What GitHub says of a comment's line, or its file, that it has no place for, though git does.
const lineRefused = /\b(?:line|path) could not be resolved/iu;

type Unanswered = Extract<Outcome, { reason: string }>["kind"];

// Why the review wasn't posted, where GitHub refused it, or couldn't be asked, by the reason that gives.
const unanswered: Record<Exclude<Unanswered, "lost">, (reason: string) => string> = {
  refused: (reason) =>
    lineRefused.test(reason)
      ? "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted."
      : `Nothing was posted, as GitHub refused the review: ${reason}`,
  unanswered: (reason) => `Nothing was posted, as GitHub couldn't be reached: ${reason}`,
};

// What to do for a review to be posted, where GitHub couldn't be asked to.
const unasked: Record<"missing" | "signedOut", (to: string, host: string) => string> = {
  missing: (to) => `Nothing was posted. Install GitHub's CLI, \`gh\`, to post to ${to}.`,
  signedOut: (to, host) =>
    `Nothing was posted. Sign in with \`gh auth login --hostname ${host}\` to post to ${to}.`,
};

// What stopped the review from being posted, but where an earlier one isn't settled, which the review says
// for as long as it isn't.
function stoppedSaid(
  { why, url }: Extract<Outcome, { kind: "stopped" }>,
  to: string,
): Told | undefined {
  return why === "unsettled"
    ? undefined
    : {
        ...same("warning", stops[why](to)),
        url: url ?? undefined,
        isOfPending: why === "pending",
      };
}

// What's said once posting a review is over: what was posted, and how many of its comments weren't, or
// why it wasn't, and what to do about it. Nothing where it isn't known whether it was, which the review
// says for as long as it's being found out.
export function toldOf(outcome: Outcome, posted: Posted): Told | undefined {
  const { pullRequest } = posted;
  const to = toPull(pullRequest);

  if (outcome.kind === "lost") {
    return undefined;
  }

  if (outcome.kind === "posted") {
    return postedSaid(posted, outcome);
  }

  if (outcome.kind === "stopped") {
    return stoppedSaid(outcome, to);
  }

  return same(
    "error",
    "reason" in outcome
      ? unanswered[outcome.kind](outcome.reason)
      : unasked[outcome.kind](to, pullRequest.host),
  );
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

  const { comments, replies, hasMessage, verdict, resolved, unresolved } = came;
  const message = hasMessage ? "your message" : undefined;
  const contents = contentsOf({ comments, replies, message });
  const did = `${lowered(verdicts[verdict].did(contents))}${withThreads("resolved", resolved)}`;
  const stay = unresolvedSaid(unresolved, pullRequest);

  return {
    severity: stay.length === 0 ? "done" : "warning",
    said: [`It got there: ${did}.`, ...stay].join(" "),
    toast: [`Your review got to ${to}: ${did}.`, ...stay].join(" "),
    unresolved: unresolved.map(({ thread }) => thread),
  };
}

export interface MessageText {
  label: string;
  hint: string;
}

// What the review says while it's being found out whether what was posted got there.
export const checking: ReviewNotice = {
  severity: "waiting",
  said: "GitHub didn't answer. Checking whether your review got there: this can take two minutes.",
};

// What the review says while it's being posted, as the bar does, though the branch checked out since has
// no pull request.
export function postingSaid(pullRequest: Pick<Named, "number"> | undefined): string {
  return `Posting${pullRequest === undefined ? "" : ` to #${pullRequest.number}`}\u2026`;
}

// What the bar says, though the review's closed: that it's being posted, or being found out whether it
// was.
export function progressSaid(
  pullRequest: Pick<Named, "number"> | undefined,
  { isPosting, settled }: { isPosting: boolean; settled: Settled },
): string | undefined {
  if (pullRequest === undefined) {
    return undefined;
  }

  if (isPosting) {
    return postingSaid(pullRequest);
  }

  return settled === "checking"
    ? `Checking whether your review got to #${pullRequest.number}\u2026`
    : undefined;
}

// What the box for the review's message is called, and what it says while it's empty, by what Enter does
// with it: posts it to the pull request, or has an agent chosen to send it to, which is asked that where
// it's left empty.
export function messageText(
  pullRequest: Pick<Named, "number"> | undefined,
  prompt: string,
): MessageText {
  if (pullRequest === undefined) {
    return { label: "Message for the agent", hint: prompt };
  }

  const label = `Message for ${toPull(pullRequest)}`;

  return { label, hint: label };
}
