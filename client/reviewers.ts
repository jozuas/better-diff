import type { PullReview } from "../shared/pull-threads";
import { authorOf, startOf } from "./thread-said";
import { standing } from "./verdicts";

// The review of each reviewer's that the pull request's tab has a row of: the one that counts, but of
// one who only commented, only where they said something besides.
export function reviewersOf(reviews: readonly PullReview[]): PullReview[] {
  return standing(
    reviews.filter(({ verdict, body }) => verdict !== "commented" || body.trim() !== ""),
  );
}

// What someone did by a review, whatever's become of it since.
export const did: Readonly<Record<PullReview["verdict"], string>> = {
  approved: "approved",
  changesRequested: "requested changes",
  commented: "commented",
  dismissed: "reviewed",
};

// What a review says of who wrote it, before the rest of what it says of them: the viewer as `You`.
export interface VerdictSaid {
  who: string;
  said: string;
}

export function verdictSaid(
  { author, verdict }: Pick<PullReview, "author" | "verdict">,
  viewer: string,
): VerdictSaid {
  const isViewer = author === viewer;

  if (verdict === "dismissed") {
    return {
      who: isViewer ? "Your" : `${authorOf({ author })}'s`,
      said: "review was dismissed",
    };
  }

  return { who: isViewer ? "You" : authorOf({ author }), said: did[verdict] };
}

// What a review's row says: whose it is, how its message starts, all of that as it's read aloud, and
// whether it's unfolded, given whether it's to be, where it has a message to unfold.
interface ReviewShown extends VerdictSaid {
  start: string;
  says: string;
  unfolded: boolean | undefined;
}

export function reviewShown(
  review: Pick<PullReview, "author" | "verdict" | "body">,
  viewer: string,
  isUnfolded: boolean,
): ReviewShown {
  const { who, said } = verdictSaid(review, viewer);
  const start = startOf(review.body);

  return start === ""
    ? { who, said, start, says: `${who} ${said}`, unfolded: undefined }
    : { who, said, start, says: `${who} ${said}: ${start}`, unfolded: isUnfolded };
}
