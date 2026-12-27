import { isDeepStrictEqual } from "node:util";

import type { CommentPlace, Posting } from "../shared/posting";
import type { Attempts, PostingOn } from "./attempts";
import type { GitHubReviews, ViewerReview } from "./github-reviews";
import { settleAll, stopped } from "./settling";
import type { Around as AroundSettling } from "./settling";
import { isPending, saysNothing, toPost } from "./to-post";
import type { Input, ToPost } from "./to-post";

// What's asked before posting beside the workspace.
export interface AroundBefore extends AroundSettling {
  // Where the comments given go on the pull request, by their IDs, once its commits are here: none
  // where they can't be.
  placesOf: (input: Input) => Promise<ReadonlyMap<number, CommentPlace> | null>;
}

// Why nothing's posted, where the comments don't all go where the view showed they do.
async function misplaced(
  input: Input,
  places: AroundBefore["placesOf"],
): Promise<Posting | undefined> {
  const now = await places(input);

  if (now === null) {
    return stopped("missing");
  }

  const isAsShown = input.comments.every(({ comment, place }) => {
    const at = now.get(comment.id);

    return isDeepStrictEqual(at, { ...at, kind: "postable", place });
  });

  return isAsShown ? undefined : stopped("changed");
}

// Whether the last the viewer said of the pull request, but for comments, is that they approve of it at
// the commit, by their reviews of it.
function approvalOf(reviews: readonly ViewerReview[], commit: string): ViewerReview | undefined {
  const last = reviews.findLast(({ state }) => state !== "COMMENTED");

  return last?.state === "APPROVED" && last.commit === commit ? last : undefined;
}

// What's to be posted, by what's read before it is: the attempts the workspace keeps, and the viewer's
// reviews of the pull request, of which one can approve of it already, where there's nothing else to say.
interface Ready {
  review: ToPost;
  before: Attempts;
  reviews: GitHubReviews;
  mine: readonly ViewerReview[];
  approval: ViewerReview | undefined;
}

// That, once those posted from the workspace before it are, or aren't, or why it isn't to be.
export async function beforePosting(
  on: PostingOn,
  around: AroundBefore,
  input: Input,
): Promise<Ready | { stop: Posting }> {
  const { pullRequest, head, verdict } = input;
  const { left } = await settleAll(on, around);

  if (left !== undefined) {
    return left;
  }

  const kept = await on.read();
  const review = toPost(input, kept.attempts);
  const isBare = saysNothing(review);

  if (isBare && verdict !== "APPROVE") {
    return { stop: stopped(review.left.length === 0 ? "edited" : "elsewhere") };
  }

  if (!isPending(kept, review, pullRequest)) {
    return { stop: stopped("edited") };
  }

  const moved = await misplaced({ ...input, comments: review.comments }, around.placesOf);

  if (moved !== undefined) {
    return { stop: moved };
  }

  const reviews = around.reviewsOf(pullRequest);
  const mine = await reviews.mine();

  if (mine.kind !== "read") {
    return { stop: mine };
  }

  const pending = mine.reviews.find(({ state }) => state === "PENDING");

  return pending === undefined
    ? {
        review,
        before: kept.attempts,
        reviews,
        mine: mine.reviews,
        approval: isBare ? approvalOf(mine.reviews, head) : undefined,
      }
    : { stop: stopped("pending", pending.url) };
}
