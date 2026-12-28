import type { PullReview, ThreadsRead } from "./pull-threads";

export interface OwnReview extends PullReview {
  commit: string;
}

// The viewer's reviews on GitHub that say something of the pull request, the last last: not one that's
// only replies, as GitHub makes of each reply, which says nothing of what's changed since the review
// before it. GitHub doesn't say which comments a review has, so one that says nothing itself, and
// neither approves nor requests changes, has those the viewer started threads with since the one before.
export function ownReviews({
  viewer,
  reviews,
  threads,
}: Pick<ThreadsRead, "viewer" | "reviews" | "threads">): PullReview[] {
  const own = reviews.filter(({ author }) => author === viewer);

  const started = threads
    .flatMap(({ comments }) => comments.slice(0, 1))
    .filter(({ author }) => author === viewer);

  return own.filter(({ verdict, body, submitted }, at) => {
    const before = own[at - 1]?.submitted ?? 0;

    return (
      verdict !== "commented" ||
      body !== "" ||
      started.some(({ written }) => written > before && written <= submitted)
    );
  });
}

// The viewer's last review of the pull request on GitHub, of those whose commit GitHub still has, which
// what's changed since goes from.
export function ownReview(
  read: Pick<ThreadsRead, "viewer" | "reviews" | "threads">,
): OwnReview | undefined {
  return ownReviews(read)
    .flatMap(({ commit, ...review }) => (commit === null ? [] : [{ ...review, commit }]))
    .at(-1);
}
