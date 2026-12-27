import type { Verdict } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import type { Reply } from "../shared/replies";
import type { Addressee, ReviewComment } from "../shared/review";
import { finishedOf } from "../shared/unfinished";
import { messageText, misaddressed } from "./addressee-said";
import type { MessageText } from "./addressee-said";
import { reviewPrompt } from "./comments";
import { destinationsOf, destinationsTo, keptFor, startsTo, takenOutSaid } from "./destinations";
import type { Destinations, Whose } from "./destinations";
import { lateNote } from "./late";
import { refusalIn, toAsk } from "./post-question";
import type { PostedFrom, ToAsk } from "./post-question";
import { noticesOf } from "./post-state";
import type { PostState } from "./post-state";
import type { Refusal } from "./posting";
import { postingSaid } from "./posting-progress";
import { postLabel, refusalSaid } from "./posting-said";
import type { ReviewNotice } from "./posting-told";
import type { Replies } from "./replying";
import type { Review } from "./review-context";
import { counted, reviewTitle } from "./review-text";
import { agentNeedsSaid, unfinishedCount, unfinishedNote, unfinishedOf } from "./unfinished";
import type { Unsaved } from "./unsaved";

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
  // What it's headed with, and whether it has a comment that can be sent.
  title: string;
  hasComments: boolean;
  // Whether it takes a verdict, as one of someone else's pull request does, and the one it's posted with.
  takesVerdict: boolean;
  verdict: Verdict;
  asks: ToAsk;
  // What the button that asks to post it says.
  postSays: string;
  message: MessageText;
  // Whom the message is for, or would be, started now, once that's known.
  messageTo: Addressee | undefined;
  notices: ReviewNotice[];
  // Why it can't be posted with each verdict, if it can't.
  refusals: (verdict: Verdict) => Refusal | undefined;
  // Why it can't be posted with that verdict, as it's said beside them, if it can't.
  refused: string | undefined;
  // What it needs before it can go to the first of its destinations, where nothing else in it says so.
  needs: string | undefined;
  // What's said of what an agent it's sent to gets, and doesn't.
  agentNotes: string[];
}

interface Pending {
  // Those pending.
  comments: readonly Pick<ReviewComment, "id" | "unfinished">[];
  replies: readonly Reply[];
}

interface Shown extends Pending, PostedFrom {
  whose: Whose;
  state: PostState;
  trying: Trying;
  written: string;
}

interface Given extends Omit<Shown, "unfinished"> {
  // The message, as it's kept.
  message: string;
  // What's being written that isn't saved, if anything.
  unsaved: Unsaved | undefined;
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
function noticesNow({ whose, state, trying }: Shown): ReviewNotice[] {
  const { sending, isPosting, last } = trying;

  if (isPosting) {
    return [{ severity: "waiting", said: postingSaid(pullOf(whose)) }];
  }

  if (sending) {
    return [{ severity: "waiting", said: "Sending to the agent\u2026" }];
  }

  return noticesOf(state, last);
}

// How many comments go to an agent, and what they're taken out of as they do, where they are of anything.
function commentsLeave(comments: number, whose: Whose): string[] {
  const takenOut = takenOutSaid(whose);

  return takenOut === undefined || comments === 0
    ? []
    : [`Send ${counted(comments, "comment", "comments").join("")} to`, takenOut];
}

// That the replies pending aren't sent to an agent, but stay so for the pull request.
function repliesStay(replies: number, pullRequest: PullRequest | undefined): string[] {
  if (replies === 0 || pullRequest === undefined) {
    return [];
  }

  const stay = replies === 1 ? "1 reply stays" : `${replies} replies stay`;

  return [`${stay} pending for #${pullRequest.number}`];
}

// Why the review can't be posted with the verdict, as it says it, if it can't.
function refusedSaid(
  { whose, state, comments, unfinished }: Shown,
  verdict: Verdict,
): string | undefined {
  const refusal = refusalIn(whose, state, verdict);

  return refusal && refusalSaid(refusal, comments.length, unfinished);
}

// What the review needs before it can go to the first of its destinations, but where its verdicts, or a
// notice, say so.
function needsNow(
  { whose, state, comments, unfinished }: Shown,
  primary: Destinations["primary"],
  refused: string | undefined,
): string | undefined {
  if (primary === "agent") {
    return comments.length === 0 ? agentNeedsSaid(unfinished) : undefined;
  }

  return primary === "post" && whose.kind === "own" && state.kind === "ready" ? refused : undefined;
}

export function reviewView({ unsaved, message, ...pending }: Given): ReviewView {
  const shown: Shown = {
    ...pending,
    messageTo: keptFor({ message, messageTo: pending.messageTo }, pending.whose.kind),
    comments: finishedOf(pending.comments),
    replies: finishedOf(pending.replies),
    unfinished: unfinishedOf(pending, unsaved),
  };

  const { whose, state, trying, comments, replies, messageTo: given, unfinished, hasLate } = shown;
  const pullRequest = pullOf(whose);
  const takesVerdict = whose.kind === "other";
  const verdict = takesVerdict ? trying.verdict : "COMMENT";
  const hasComments = comments.length > 0;
  const starts = destinationsOf(whose.kind, hasComments);
  const messageTo = given ?? startsTo(whose, starts);
  const goes = given === undefined ? starts : destinationsTo(given, whose, hasComments);
  // While it's on its way, what it had is gone, and it needs nothing.
  const refused = trying.sending ? undefined : refusedSaid(shown, verdict);

  return {
    ...goes,
    pullRequest,
    title: reviewTitle(
      {
        comments: comments.length,
        replies: replies.length,
        unfinished: unfinishedCount(unfinished),
      },
      pullRequest,
    ),
    hasComments,
    takesVerdict,
    verdict,
    asks: trying.sending ? "never" : toAsk(whose, state, verdict, shown),
    postSays:
      pullRequest === undefined ? "" : postLabel(pullRequest, takesVerdict ? verdict : undefined),
    message: messageText(messageTo, reviewPrompt),
    messageTo,
    notices: noticesNow(shown),
    refusals: (option) => refusalIn(whose, state, option),
    refused,
    needs: trying.sending ? undefined : needsNow(shown, goes.primary, refused),
    agentNotes: [
      ...commentsLeave(comments.length, whose),
      ...misaddressed(given, "agent"),
      ...repliesStay(replies.length, pullRequest),
      ...unfinishedNote(unfinished),
      ...lateNote(hasLate),
    ],
  };
}
