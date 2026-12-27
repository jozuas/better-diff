import type { Resolves } from "../server/finishing";
import type { GitHubReviews, ViewerReview } from "../server/github-reviews";
import { attemptOf } from "../server/review-marker";
import type { Metadata } from "../shared/kept-review";
import type { Verdict } from "../shared/posting";

type Draft = Parameters<GitHubReviews["create"]>[2][number];

// The commit the pull request's at.
export const pullCommit = "a".repeat(40);

// What a user writes in a review of theirs on GitHub's own page.
export const theirs = "written on GitHub";

interface Review extends ViewerReview {
  // The attempt it was made for, by the mark it was made with: none where a user made it.
  madeFor: string | undefined;
  // Whether a user has written something in it, on GitHub's own page.
  isTheirs: boolean;
  isDeleted: boolean;
}

// What posting a review changes: what the workspace keeps, and on GitHub, the viewer's reviews, and which
// threads are resolved.
export interface World {
  metadata: Metadata;
  reviews: Review[];
  resolved: readonly string[];
  // The reviews as they were before the last change of them, for a list of them that's behind.
  before: Review[];
  // What happens at the moment that the next review's made, before that's answered, one after another.
  asMade: readonly Happening[];
}

// What a user does to the review they have pending on GitHub, on its own page: submits it, with nothing
// written for its text, adds a comment to it, or to one started for that, takes out its first comment,
// or discards it.
export type Hand = "submits" | "adds" | "takesOut" | "discards";

// What the workspace is to keep, and what a user does on GitHub's own page, to the review pending there,
// or to post one of their own at once.
export type Happening =
  | { to: "keep"; patch: Metadata }
  | { to: "there"; does: Hand }
  | { to: "postThere"; commit: string; threads: readonly Draft[] };

// That, and what else posting asks of the host and of GitHub, one at a time.
export type Operation =
  | Happening
  | { to: "keeps" }
  | { to: "mine" }
  | { to: "read"; id: string }
  | { to: "create"; commit: string; body: string; threads: readonly Draft[] }
  | { to: "reply"; id: string; body: string }
  | { to: "submit"; id: string; verdict: Verdict; body: string }
  | { to: "remove"; id: string }
  | { to: "resolve"; thread: string };

type Came<Asked extends keyof GitHubReviews> = Awaited<ReturnType<GitHubReviews[Asked]>>;

// What comes of each.
export type Answer =
  | { to: "keep" | "there" | "postThere" }
  | { to: "keeps"; came: Metadata }
  | { to: "mine"; came: Came<"mine"> }
  | { to: "read"; came: Came<"read"> }
  | { to: "create"; came: Came<"create"> }
  | { to: "reply"; came: Came<"reply"> }
  | { to: "submit"; came: Came<"submit"> }
  | { to: "remove"; came: Came<"remove"> }
  | { to: "resolve"; came: Awaited<ReturnType<Resolves["resolve"]>> }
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

function commentOf(id: string, { place, body }: Draft): ViewerReview["comments"][number] {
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
    isTheirs: false,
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

const onTheirs: Draft = {
  place: { path: "theirs.txt", side: "RIGHT", line: 1 },
  body: theirs,
};

// What the review is once the user's done it, but to submit one that isn't there.
function byHand(review: Review, does: Hand): Review {
  const { comments } = review;

  const now: Record<Hand, Partial<Review>> = {
    submits: { state: "COMMENTED", body: "" },
    adds: { comments: [...comments, commentOf(`${review.id}, theirs`, onTheirs)], isTheirs: true },
    takesOut: { comments: comments.slice(1) },
    discards: { isDeleted: true },
  };

  return { ...review, ...now[does] };
}

function doneThere(world: World, does: Hand): World {
  const { reviews } = world;
  const pending = reviews.find(isPending);

  if (pending !== undefined) {
    return withReview(world, byHand(pending, does));
  }

  const started = reviewOf(world, { body: "", commit: pullCommit, threads: [] });

  return does === "adds" ? changed(world, [...reviews, byHand(started, does)]) : world;
}

function postedThere(
  world: World,
  { commit, threads }: Extract<Operation, { to: "postThere" }>,
): World {
  const review = reviewOf(world, { body: "", commit, threads });

  return changed(world, [...world.reviews, { ...review, state: "COMMENTED" }]);
}

function readById({ reviews }: World, id: string): ViewerReview | null {
  const found = reviews.find((review) => review.id === id && !review.isDeleted);

  return found === undefined ? null : shown(found);
}

function happened(world: World, happening: Happening): World {
  if (happening.to === "keep") {
    return { ...world, metadata: kept(world.metadata, happening.patch) };
  }

  return happening.to === "there"
    ? doneThere(world, happening.does)
    : postedThere(world, happening);
}

// The world once they've all happened, one after another.
export function allHappened(world: World, [first, ...rest]: readonly Happening[]): World {
  return first === undefined ? world : allHappened(happened(world, first), rest);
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
  const { asMade } = world;
  const made = changed({ ...world, asMade: [] }, [...world.reviews, review]);

  return {
    world: allHappened(made, asMade),
    answer: { to: "create", came: { kind: "done", review: shown(review) } },
  };
}

// Does it, and says what comes of it.
export function done(world: World, operation: Operation, rules: Rules): Done {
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

  if (operation.to === "resolve") {
    const { to, thread } = operation;
    const { resolved } = world;

    return resolved.includes(thread)
      ? { world, answer: { to, came: { kind: "already" } } }
      : {
          world: { ...world, resolved: [...resolved, thread] },
          answer: { to, came: { kind: "resolved" } },
        };
  }

  return operation.to === "reply" || operation.to === "submit" || operation.to === "remove"
    ? changedReview(world, operation)
    : { world: happened(world, operation), answer: { to: operation.to } };
}
