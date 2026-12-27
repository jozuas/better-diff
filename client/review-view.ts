import type { Verdict } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { reviewPrompt } from "./comments";
import { destinationsOf } from "./destinations";
import type { Destinations, Whose } from "./destinations";
import type { Hint } from "./key-hints";
import type { ListPlace } from "./list-focus";
import { refusalIn, toAsk } from "./post-question";
import type { PostQuestion, ToAsk } from "./post-question";
import { noticesOf } from "./post-state";
import type { PostState } from "./post-state";
import type { PostFacts } from "./post-warnings";
import type { Refusal } from "./posting";
import { confirmLabel, messageText, postingSaid, postLabel } from "./posting-said";
import type { MessageText } from "./posting-said";
import type { ReviewNotice } from "./posting-told";
import type { Replies } from "./replying";
import type { Review } from "./review-context";
import { hintsInReview } from "./review-hints";

// The attempts to send the review, or to post it: whether one's being made, and whether it posts it, what
// there is to say of the last, and the verdict to post it with, where it takes one.
export interface Trying {
  sending: boolean;
  isPosting: boolean;
  last: ReviewNotice | undefined;
  verdict: Verdict;
}

// What the review shows by whose pull request it's of, and what can be done with it now.
export interface ReviewView extends Destinations {
  pullRequest: PullRequest | undefined;
  // Whether it takes a verdict, as one of someone else's pull request does, and the one it's posted with.
  takesVerdict: boolean;
  verdict: Verdict;
  asks: ToAsk;
  // What the button that asks to post it says.
  postSays: string;
  message: MessageText;
  notices: ReviewNotice[];
  // Why it can't be posted with each verdict, if it can't.
  refusals: (verdict: Verdict) => Refusal | undefined;
}

interface Shown {
  whose: Whose;
  state: PostState;
  trying: Trying;
  // How many comments are pending.
  comments: number;
  written: string;
  // How far the pull request's branch and HEAD are apart, so far as it's known.
  apart?: PostFacts["apart"];
}

// What's being written in the review, or under a line, by what tells it apart from anything else that
// might be: it isn't posted until it's saved.
export function writtenIn(
  review: Pick<Review, "editing"> | undefined,
  replies: Pick<Replies, "replying"> | undefined,
): string {
  return JSON.stringify([review?.editing, replies?.replying]);
}

function pullOf(whose: Whose): PullRequest | undefined {
  return "pullRequest" in whose ? whose.pullRequest : undefined;
}

// What the review says at its top: that it's on its way, or else what came of the last try.
function noticesNow({ whose, state, trying, comments }: Shown): ReviewNotice[] {
  const { sending, isPosting, last } = trying;

  if (isPosting) {
    return [{ severity: "waiting", said: postingSaid(pullOf(whose)) }];
  }

  if (sending) {
    return [{ severity: "waiting", said: "Sending to the agent\u2026" }];
  }

  const read = "read" in whose ? whose.read : undefined;
  const resolved = read?.threads.filter(({ isResolved }) => isResolved).map(({ id }) => id);

  return noticesOf(state, last, {
    comments,
    hasPending: read !== undefined && read.pending !== null,
    resolved: new Set(resolved),
  });
}

export function reviewView(shown: Shown): ReviewView {
  const { whose, state, trying, comments } = shown;
  const pullRequest = pullOf(whose);
  const takesVerdict = whose.kind === "other";
  const verdict = takesVerdict ? trying.verdict : "COMMENT";
  const destinations = destinationsOf(whose.kind, comments > 0);

  return {
    ...destinations,
    pullRequest,
    takesVerdict,
    verdict,
    asks: trying.sending ? "never" : toAsk(whose, state, verdict, shown),
    postSays:
      pullRequest === undefined ? "" : postLabel(pullRequest, takesVerdict ? verdict : undefined),
    message: messageText(destinations.primary === "post" ? pullRequest : undefined, reviewPrompt),
    notices: noticesNow(shown),
    refusals: (option) => refusalIn(whose, state, option),
  };
}

// The places keys move focus through in the review after its message: its verdict, if it takes one, and
// what it lists.
export function orderOf(takesVerdict: boolean, listed: readonly ListPlace[]): ListPlace[] {
  return [...(takesVerdict ? (["verdict"] as const) : []), ...listed];
}

// Does what Enter does in the review's message, or on its verdict: answers the question asked, or else
// does as its first button does.
export function submitReview(
  { primary }: Pick<ReviewView, "primary">,
  asked: PostQuestion | undefined,
  { onPost, onAgent }: { onPost: () => void; onAgent: () => void },
): void {
  if (asked !== undefined || primary === "post") {
    onPost();
  } else if (primary === "agent") {
    onAgent();
  }
}

// What the first button says it does, while it can be pressed.
function submitsSaid(
  { primary, asks, postSays }: ReviewView,
  isSendable: boolean,
): string | undefined {
  if (primary === "agent") {
    return isSendable ? "Send to agent" : undefined;
  }

  return asks === "never" ? undefined : postSays.replace("\u2026", "");
}

// What the strip of keys names of what's under a place, which has the place after it, if any.
function underSaid(next: ListPlace | undefined): string | undefined {
  if (next === undefined) {
    return undefined;
  }

  return next === "verdict" ? "Verdict" : "Comments";
}

// The keys that work in the review's message, or on its verdict, which has the place after it, if any:
// while the question's asked, those that answer it.
export function submitHints(
  place: "message" | "verdict",
  view: ReviewView,
  now: { asked: PostQuestion | undefined; isSendable: boolean; next: ListPlace | undefined },
  mac: boolean,
): Hint[] {
  return now.asked === undefined
    ? hintsInReview[place](submitsSaid(view, now.isSendable), underSaid(now.next), mac)
    : hintsInReview.postQuestion(confirmLabel(now.asked.verdict), mac);
}
