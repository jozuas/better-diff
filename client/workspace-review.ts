import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { AsideMessage, LateMessage } from "../shared/aside";
import type { Told } from "../shared/kept-review";
import type { LastReviewed, LastReviews } from "../shared/last-reviewed";
import { bodyOf, changedBy, noReview, reviewChange } from "../shared/review";
import type {
  Addressee,
  Mark,
  Review,
  ReviewChange,
  ReviewComment,
  SeenThread,
  reviewChangeRpc,
} from "../shared/review";
import type { LeftWrites } from "./left-writes";
import { newWriter, writing } from "./writing";
import type { Changing, Heard, Writing } from "./writing";

// The review as a view shows it, with what changes it.
export interface ReviewState {
  comments: readonly ReviewComment[];
  message: string;
  // Whom that's for, while it says something, once that's known.
  messageTo: Addressee | undefined;
  // The worktree as the last review was sent of it on the branch checked out, or that there's none, once
  // it's known.
  reviewed: LastReviewed | undefined;
  // The files marked as reviewed.
  marks: readonly Mark[];
  // The resolved threads the viewer's been on, or has resolved here, as they were then.
  seen: readonly SeenThread[];
  // The messages set aside, each for a pull request.
  aside: readonly AsideMessage[];
  // Those that came late, as another had been written in place of what each was typed over.
  late: readonly LateMessage[];
  onChange: (...changes: ReviewChange[]) => void;
}

// The same, as the workspace keeps it: with the worktrees last reviewed on each branch, once they're known.
export interface ReviewKept extends Omit<ReviewState, "reviewed"> {
  reviewed: LastReviews | undefined;
}

// A view's review of the workspace, as the plugin's server has the workspace keep it, whose comments,
// marks and threads seen are each the same until they change, so that what shows them isn't rendered again as the
// message is typed.
export interface Reviewing extends Omit<Writing<Review, ReviewChange>, "told"> {
  told: (told?: Told) => void;
}

// Those shown, where the next are the same.
function unlessChanged<Listed>(next: Listed[], shown: Listed[]): Listed[] {
  return JSON.stringify(next) === JSON.stringify(shown) ? shown : next;
}

// The kinds of changes that change the review's message, or one beside it.
const ofMessages: ReadonlySet<ReviewChange["kind"]> = new Set([
  "message",
  "restore",
  "setAside",
  "takeBack",
  "forget",
  "useLate",
  "deleteLate",
]);

// The changes not sent yet with the one made after them. A message typed on over what one of them typed
// takes its place, as typed over what that was, unless another changed the messages since, or that emptied
// it, as what's typed then may be for another.
function withMade(unsent: readonly ReviewChange[], made: ReviewChange): ReviewChange[] {
  const at = unsent.findLastIndex(({ kind }) => ofMessages.has(kind));
  const before = unsent[at];

  return made.kind === "message" &&
    before?.kind === "message" &&
    before.text === made.said &&
    bodyOf(before.text) !== undefined &&
    before.said !== undefined
    ? [...unsent.toSpliced(at, 1), { ...made, said: before.said }]
    : [...unsent, made];
}

// How a review's changed.
const changingReview: Changing<Review, ReviewChange> = {
  none: noReview,
  changedBy,
  read: (change) => reviewChange.parse(change),
  shownNext: (next, shown) => ({
    ...next,
    comments: unlessChanged(next.comments, shown.comments),
    marks: unlessChanged(next.marks, shown.marks),
    ...(next.seen !== undefined && { seen: unlessChanged(next.seen, shown.seen ?? []) }),
  }),
  joined: (unsent, made) => {
    let joined = [...unsent];

    for (const change of made) {
      joined = withMade(joined, change);
    }

    return joined;
  },
};

// What a view sends its writes to the plugin's server with, and hears that a change couldn't be
// kept with, and what it shows as it's told of the workspace.
export interface Sending {
  change: (input: RpcInput<typeof reviewChangeRpc>) => Promise<RpcOutput<typeof reviewChangeRpc>>;
  failed: () => void;
  heard?: (heard: Heard<Review, ReviewChange>) => void;
}

// A view's review of the workspace, of a writer of its own, sending its
// writes, and hearing those that couldn't be kept, with the latest of what does each, and leaving
// writes to the workspace's next view as `left` keeps them.
export function reviewingThrough(
  workspace: string,
  latest: { readonly current: Sending },
  left: LeftWrites<ReviewChange>,
): Reviewing {
  const review = writing(changingReview, {
    writer: newWriter(),
    send: async (sent) => {
      await latest.current.change({ workspace, ...sent });
    },
    failed: () => {
      latest.current.failed();
    },
    left,
    heard: (heard) => {
      latest.current.heard?.(heard);
    },
  });

  return {
    ...review,
    told: (told) => {
      review.told(told === undefined ? undefined : { taken: told.taken, value: told.review });
    },
  };
}
