import type { PullReview } from "../shared/pull-threads";

// Whether the review says more than comments do.
function decides({ verdict }: PullReview): boolean {
  return verdict !== "commented";
}

// Whether the review's the one to go by, over the other of the same reviewer's: a verdict over mere
// comments, though those are later, and else the later.
function counts(review: PullReview, other: PullReview): boolean {
  return decides(review) === decides(other) ? review.submitted >= other.submitted : decides(review);
}

// Which review of each reviewer's counts: their latest verdict, or of one who only commented, their
// latest comments. Those that request changes come first, and then the latest.
export function standing(reviews: readonly PullReview[]): PullReview[] {
  const byReviewer = new Map<string | null, PullReview>();

  for (const review of reviews) {
    const other = byReviewer.get(review.author);

    if (other === undefined || counts(review, other)) {
      byReviewer.set(review.author, review);
    }
  }

  return [...byReviewer.values()].toSorted(
    (one, other) =>
      Number(other.verdict === "changesRequested") - Number(one.verdict === "changesRequested") ||
      other.submitted - one.submitted,
  );
}
