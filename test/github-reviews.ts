import type { z } from "zod";

import { hasCommit, headOf, mayWrite, newReview, Refusal, threadOn, timeOf } from "./github-state";
import type { Comment, Next, Pull, Review, Thread } from "./github-state";

type NewReview = z.output<typeof newReview>;

export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";

const states = {
  COMMENT: "COMMENTED",
  APPROVE: "APPROVED",
  REQUEST_CHANGES: "CHANGES_REQUESTED",
} as const;

// What GitHub says it couldn't do of a review as it's submitted.
const attempted = {
  COMMENT: "comment",
  APPROVE: "approve for",
  REQUEST_CHANGES: "request changes for",
} as const;

export function refuseLocked(pull: Pull): void {
  if (pull.isLocked && !mayWrite(pull)) {
    throw new Refusal("UNPROCESSABLE", "Issue is locked");
  }
}

function commentsOf(pull: Pull, review: Review): number {
  return pull.threads.flatMap(({ comments }) => comments.filter((one) => one.review === review))
    .length;
}

export function addComment(
  next: Next,
  thread: Thread,
  review: Review,
  { body, hidden }: Pick<Comment, "body" | "hidden">,
): Comment {
  const number = next();
  const comment = { id: `PRRC_${number}`, number, review, body, createdAt: timeOf(number), hidden };

  thread.comments.push(comment);

  return comment;
}

interface Started {
  review: Review;
  threads: Thread[];
}

// Has a review with its threads, all of them, or none where one can't be, and no review.
export function startReview(
  next: Next,
  pull: Pull,
  { author, state, body, commit = headOf(pull), submittedAt, threads, replies }: NewReview,
  isAnywhere: boolean,
): Started {
  if (!hasCommit(pull, commit)) {
    throw new Refusal("VALIDATION", "The commitOID is not part of the pull request");
  }

  const number = next();
  const createdAt = timeOf(number);

  const review = {
    id: `PRR_${number}`,
    number,
    author,
    state,
    body,
    commit,
    createdAt,
    submittedAt: state === "PENDING" ? null : (submittedAt ?? createdAt),
  };

  const started = threads.map((draft) =>
    threadOn({ pull, commit, id: `PRRT_${next()}` }, draft, isAnywhere),
  );

  for (const thread of started) {
    addComment(next, thread, review, thread);
  }

  for (const { thread: id, ...reply } of replies) {
    const thread = pull.threads.find((one) => one.id === id);

    if (thread === undefined) {
      throw new Error(`No thread ${id}`);
    }

    addComment(next, thread, review, reply);
  }

  pull.reviews.push(review);
  pull.threads.push(...started);
  pull.ids.push(review.id, ...started.map(({ id }) => id));

  return { review, threads: started };
}

// Publishes a pending review, with the message, or its own where it's given none.
export function submitReview(
  next: Next,
  pull: Pull,
  review: Review,
  { event, body }: { event: ReviewEvent; body?: string | null | undefined },
): void {
  refuseLocked(pull);

  const failed = `Could not ${attempted[event]} pull request review.`;

  if (review.state !== "PENDING") {
    throw new Refusal("UNPROCESSABLE", failed);
  }

  if (event !== "COMMENT" && pull.author === review.author) {
    const what = event === "APPROVE" ? "approve" : "request changes on";

    throw new Refusal("UNPROCESSABLE", `${failed} Can not ${what} your own pull request`);
  }

  const message = body ?? review.body;

  // GitHub says no more than that.
  if (event !== "APPROVE" && message === "" && commentsOf(pull, review) === 0) {
    throw new Refusal("UNPROCESSABLE", "");
  }

  review.state = states[event];
  review.body = message;
  review.submittedAt = timeOf(next());
}

export function deleteReview(pull: Pull, review: Review): void {
  if (review.state !== "PENDING") {
    throw new Refusal("UNPROCESSABLE", "Can not delete a non-pending pull request review");
  }

  for (const thread of pull.threads) {
    thread.comments = thread.comments.filter((comment) => comment.review !== review);
  }

  pull.threads = pull.threads.filter(({ comments }) => comments.length > 0);
  pull.reviews = pull.reviews.filter((one) => one !== review);
}
