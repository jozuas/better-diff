import type { Verdict } from "../shared/posting";
import { isLockedOut } from "../shared/pull-threads";
import type { Askable } from "./asking";
import type { Whose } from "./destinations";
import type { PostState } from "./post-state";
import { postWarnings } from "./post-warnings";
import type { PostFacts } from "./post-warnings";
import { refusalOf } from "./posting";
import type { PostableReview, Refusal } from "./posting";
import { postQuestion } from "./posting-said";

// What's asked before the review's posted, with what would be, and what else matters then, by a key that
// any of it that changes changes.
export interface PostQuestion {
  key: string;
  said: string;
  warnings: string[];
  verdict: Verdict;
  review: PostableReview;
}

export type ToAsk = PostQuestion | Exclude<Askable, object>;

// What it's posted from: what matters then that isn't of the pull request, nor posted.
export type PostedFrom = Pick<
  PostFacts,
  "apart" | "uncommitted" | "messageTo" | "listedFor" | "unfinished" | "hasLate" | "threads"
>;

type Read = Extract<Whose, { read: unknown }>;

function isRead(whose: Whose): whose is Read {
  return "read" in whose;
}

// Why the review can't be posted with the verdict, so far as it's known: what a pull request takes is,
// once it's read, and what there is to post, once it's known where the comments go.
export function refusalIn(whose: Whose, state: PostState, verdict: Verdict): Refusal | undefined {
  if (!isRead(whose)) {
    return undefined;
  }

  if (state.kind === "ready") {
    return refusalOf(verdict, state.review, whose.read);
  }

  return isLockedOut(whose.read) ? "locked" : undefined;
}

// What asking to post the review with the verdict asks. What's `written` and not yet saved, as an edit of
// one of its comments, isn't posted, so that as that starts, or ends, it's another question. How many
// files aren't committed is only something to know, which an agent at work changes: it's the same one.
export function toAsk(
  whose: Whose,
  state: PostState,
  verdict: Verdict,
  { written, ...facts }: PostedFrom & { written: string },
): ToAsk {
  if (
    whose.kind === "none" ||
    whose.kind === "unknown" ||
    state.kind === "stopped" ||
    refusalIn(whose, state, verdict) !== undefined
  ) {
    return "never";
  }

  if (state.kind === "finding" || !isRead(whose)) {
    return "finding";
  }

  const { pullRequest, read } = whose;
  const { review } = state;
  const said = postQuestion(verdict, review, pullRequest, read.viewer);
  const { number } = pullRequest;
  const all = { ...facts, read, verdict, review, number };
  const matters = postWarnings({ ...all, uncommitted: 0 });

  return {
    key: JSON.stringify([said, matters, verdict, review, read.head, read.into, written]),
    said,
    warnings: postWarnings(all),
    verdict,
    review,
  };
}

// The question that shows, if one does, by its key.
export function questionOf(asks: ToAsk, shown: string | undefined): PostQuestion | undefined {
  return asks === "never" || asks === "finding" || asks.key !== shown ? undefined : asks;
}
