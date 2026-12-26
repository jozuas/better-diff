import type { DraftThread, GitHubReviews, ViewerReview } from "../server/github-reviews";
import { attemptOf } from "../server/review-marker";
import type { Metadata } from "../shared/kept-review";
import type { Verdict } from "../shared/posting";

// The commit the pull request's at.
export const pullCommit = "a".repeat(40);

// What a user writes in a review of theirs on GitHub's own page.
export const theirs = "written on GitHub";

interface Review extends ViewerReview {
  // The attempt it was made for, by the mark it was made with.
  madeFor: string | undefined;
  isDeleted: boolean;
}

// What posting a review changes: what the workspace keeps, and the viewer's reviews on GitHub.
export interface World {
  metadata: Metadata;
  reviews: Review[];
  // The reviews as they were before the last change of them, for a list of them that's behind.
  before: Review[];
}

// What posting asks of the host and of GitHub, one at a time, and what a user does on GitHub's page.
export type Operation =
  | { to: "keep"; patch: Metadata }
  | { to: "keeps" }
  | { to: "mine" }
  | { to: "read"; id: string }
  | { to: "create"; commit: string; body: string; threads: readonly DraftThread[] }
  | { to: "reply"; id: string; body: string }
  | { to: "submit"; id: string; verdict: Verdict; body: string }
  | { to: "remove"; id: string }
  // On GitHub's page: to submit whatever's pending there, with a text or none, and to add a comment.
  | { to: "submitThere"; body: string | undefined }
  | { to: "addThere" };

type Came<Asked extends keyof GitHubReviews> = Awaited<ReturnType<GitHubReviews[Asked]>>;

// What comes of each.
export type Answer =
  | { to: "keep" | "submitThere" | "addThere" }
  | { to: "keeps"; came: Metadata }
  | { to: "mine"; came: Came<"mine"> }
  | { to: "read"; came: Came<"read"> }
  | { to: "create"; came: Came<"create"> }
  | { to: "reply"; came: Came<"reply"> }
  | { to: "submit"; came: Came<"submit"> }
  | { to: "remove"; came: Came<"remove"> }
  // The host doesn't answer, so asking it fails.
  | { to: "nothing" };

// How GitHub keeps a user to one pending review for a pull request, though not where two are started
// at once, and whether its lists of them can be behind.
export interface Rules {
  allowsSeveral: boolean;
  isBehind: boolean;
}

const refused = { kind: "notDone", failure: { kind: "refused", reason: "Refused" } } as const;

const states = {
  COMMENT: "COMMENTED",
  APPROVE: "APPROVED",
  REQUEST_CHANGES: "CHANGES_REQUESTED",
} as const;

function isPending({ state, isDeleted }: Review): boolean {
  return state === "PENDING" && !isDeleted;
}

function shown({ id, state, url, body, commit, comments }: Review): ViewerReview {
  return { id, state, url, body, commit, comments };
}

// The viewer's reviews as GitHub lists them: those submitted, and then those pending.
export function listed(reviews: readonly Review[]): Came<"mine"> {
  const there = reviews.filter(({ isDeleted }) => !isDeleted);

  return {
    kind: "read",
    reviews: [
      ...there.filter((review) => !isPending(review)),
      ...there.filter((review) => isPending(review)),
    ].map(shown),
  };
}

function commentOf(id: string, { place, body }: DraftThread): ViewerReview["comments"][number] {
  const { path, line, start } = place;

  return { id, path, line, start: start?.line ?? null, body, replyTo: null };
}

function reviewOf(
  world: World,
  { body, commit, threads }: Omit<Extract<Operation, { to: "create" }>, "to">,
): Review {
  const id = `review ${world.reviews.length + 1}`;

  return {
    id,
    state: "PENDING",
    url: `https://github.com/ada/app/pull/1#${world.reviews.length + 1}`,
    body,
    commit,
    comments: threads.map((thread, index) => commentOf(`${id}, ${index}`, thread)),
    madeFor: attemptOf(body),
    isDeleted: false,
  };
}

function changed(world: World, reviews: Review[]): World {
  return { ...world, reviews, before: world.reviews };
}

function withReview(world: World, now: Review): World {
  return changed(
    world,
    world.reviews.map((review) => (review.id === now.id ? now : review)),
  );
}

function kept(metadata: Metadata, patch: Metadata): Metadata {
  return Object.fromEntries(
    Object.entries({ ...metadata, ...patch }).filter(([, value]) => value !== null),
  );
}

export interface Done {
  world: World;
  answer: Answer;
}

// Changes a review that pends, which GitHub refuses for any other.
function changedReview(
  world: World,
  operation: Extract<Operation, { to: "reply" | "submit" | "remove" }>,
): Done {
  const { to, id } = operation;
  const review = world.reviews.find((each) => each.id === id && isPending(each));

  if (review === undefined) {
    return { world, answer: { to, came: refused } };
  }

  if (operation.to === "submit") {
    const { verdict, body } = operation;
    const state = states[verdict];

    return {
      world: withReview(world, { ...review, state, body }),
      answer: { to: operation.to, came: { kind: "done", state } },
    };
  }

  if (operation.to === "remove") {
    return {
      world: withReview(world, { ...review, isDeleted: true }),
      answer: { to: operation.to, came: { kind: "done" } },
    };
  }

  const comment = `${id}, reply ${review.comments.length}`;

  const reply = {
    id: comment,
    path: "replied.txt",
    line: 9,
    start: null,
    body: operation.body,
    replyTo: "their comment",
  };

  return {
    world: withReview(world, { ...review, comments: [...review.comments, reply] }),
    answer: { to: operation.to, came: { kind: "done", comment } },
  };
}

const onTheirs: DraftThread = {
  place: { path: "theirs.txt", side: "RIGHT", line: 1 },
  body: theirs,
};

function submittedThere(world: World, body: string | undefined): World {
  const pending = world.reviews.find(isPending);

  return pending === undefined
    ? world
    : withReview(world, { ...pending, state: "COMMENTED", body: body ?? pending.body });
}

function addedThere(world: World): World {
  const { reviews } = world;

  const own =
    reviews.find(isPending) ?? reviewOf(world, { body: "", commit: pullCommit, threads: [] });

  const comments = [...own.comments, commentOf(`${own.id}, theirs`, onTheirs)];

  return changed(world, [...reviews.filter(({ id }) => id !== own.id), { ...own, comments }]);
}

function readById({ reviews }: World, id: string): ViewerReview | null {
  const found = reviews.find((review) => review.id === id && !review.isDeleted);

  return found === undefined ? null : shown(found);
}

function created(
  world: World,
  operation: Extract<Operation, { to: "create" }>,
  { allowsSeveral }: Rules,
): Done {
  if (!allowsSeveral && world.reviews.some(isPending)) {
    return { world, answer: { to: "create", came: refused } };
  }

  const review = reviewOf(world, operation);

  return {
    world: changed(world, [...world.reviews, review]),
    answer: { to: "create", came: { kind: "done", review: shown(review) } },
  };
}

// Does it, and says what comes of it.
export function done(world: World, operation: Operation, rules: Rules): Done {
  if (operation.to === "keep") {
    const metadata = kept(world.metadata, operation.patch);

    return { world: { ...world, metadata }, answer: { to: operation.to } };
  }

  if (operation.to === "keeps") {
    return { world, answer: { to: operation.to, came: world.metadata } };
  }

  if (operation.to === "mine") {
    return { world, answer: { to: operation.to, came: listed(world.reviews) } };
  }

  if (operation.to === "read") {
    const review = readById(world, operation.id);

    return { world, answer: { to: operation.to, came: { kind: "read", review } } };
  }

  if (operation.to === "create") {
    return created(world, operation, rules);
  }

  if (operation.to === "submitThere") {
    return {
      world: submittedThere(world, operation.body),
      answer: { to: operation.to },
    };
  }

  return operation.to === "addThere"
    ? { world: addedThere(world), answer: { to: operation.to } }
    : changedReview(world, operation);
}
