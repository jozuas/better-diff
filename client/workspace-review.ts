import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { AsideMessage } from "../shared/aside";
import type { Told } from "../shared/kept-review";
import type { LastReviewed, LastReviews } from "../shared/last-reviewed";
import { changedBy, noReview, reviewChange } from "../shared/review";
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
import type { Changing, Writing } from "./writing";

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

// Whether the change is of the message as it's typed.
function isTyped(change: ReviewChange): boolean {
  return change.kind === "message" && change.said === undefined;
}

// Whether the change sets the message aside, if it's for another pull request.
function setsAside({ kind }: ReviewChange): boolean {
  return kind === "setAside" || kind === "takeBack";
}

// The changes not sent yet but for the messages that those made after them take the place of: any typed
// since one was last set aside, by either, where they type another.
function notRetyped(
  unsent: readonly ReviewChange[],
  made: readonly ReviewChange[],
): ReviewChange[] {
  const from = made.some(isTyped) ? [...unsent, ...made].findLastIndex(setsAside) : unsent.length;

  return unsent.filter(({ kind }, at) => kind !== "message" || at < from);
}

// How a review's changed. A message typed takes the place of those typed before that haven't been sent
// yet, but for one set aside for it. One that reaches the server long after it was typed, as a view left it, is only while the
// message is still what it was before, and never takes the place of one typed since, as on another
// client.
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
  joined: (unsent, made) => [...notRetyped(unsent, made), ...made],
  leaving: (change, { message }) =>
    change.kind === "message" ? { said: message, ...change } : change,
};

// What a view sends its writes to the plugin's server with, and hears that a change couldn't be
// kept with.
export interface Sending {
  change: (input: RpcInput<typeof reviewChangeRpc>) => Promise<RpcOutput<typeof reviewChangeRpc>>;
  failed: () => void;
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
  });

  return {
    ...review,
    told: (told) => {
      review.told(told === undefined ? undefined : { taken: told.taken, value: told.review });
    },
  };
}
