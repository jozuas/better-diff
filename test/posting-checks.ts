import { z } from "zod";

import { attemptOf } from "../server/review-marker";
import { repliesKeptIn } from "../shared/kept-replies";
import { keptIn } from "../shared/kept-review";
import type { Posting } from "../shared/posting";
import type { Came, Item } from "./posting-cases";
import type { Reached } from "./posting-checker";
import { pullCommit, theirs } from "./posting-world";
import type { World } from "./posting-world";

// What's to hold beside what always does.
export interface Expected {
  // What pended as it started.
  items: readonly Item[];
  // Whether a user submits, by hand, whatever's pending on GitHub.
  isSubmittedByHand?: boolean;
  // Whether another copy of the plugin can have what's posted pend again.
  isKeptAgain?: boolean;
  // Whether something can be posted after a copy of the plugin has settled what it found.
  isPostedLater?: boolean;
  // Whether all of it's posted in the end, or what's left settled.
  isPostedInTheEnd?: boolean;
  isSettledInTheEnd?: boolean;
  // The reviews that were there as it started, by their IDs.
  known: readonly string[];
}

// What the workspace keeps pending, by what each says, the message last.
export function pendingIn({ metadata }: World): string[] {
  const kept = keptIn(metadata);
  const replies = repliesKeptIn(metadata);

  if (kept === "unreadable" || replies === "unreadable") {
    throw new Error("What the workspace keeps can't be read.");
  }

  const { comments, message } = kept.review;

  return [...comments.map(({ body }) => body), ...replies.replies.map(({ body }) => body), message];
}

type Review = World["reviews"][number];

type Settled = Extract<Came, { isSettled: true }>;

function isSubmitted({ state }: Review): boolean {
  return state !== "PENDING";
}

function isAttempted({ madeFor }: Review): boolean {
  return madeFor !== undefined;
}

function isPending({ state, isDeleted }: Review): boolean {
  return state === "PENDING" && !isDeleted;
}

function saidIn({ body, comments }: Review): string[] {
  return [body, ...comments.map((comment) => comment.body)];
}

// All that Better Diff's own reviews say that were submitted.
function postedIn({ reviews }: World): string[] {
  return reviews.filter((review) => isAttempted(review) && isSubmitted(review)).flatMap(saidIn);
}

// All that's been posted since on the pull request's commit, by whoever.
function postedSince({ reviews }: World, { known }: Expected): string[] {
  return reviews
    .filter(
      (review) => isSubmitted(review) && review.commit === pullCommit && !known.includes(review.id),
    )
    .flatMap(saidIn);
}

const keptPosted = z.object({ summary: z.object({ unresolved: z.array(z.json()) }) });

// How many threads the workspace keeps weren't resolved, though their replies were posted.
function unresolvedIn({ metadata }: World): number {
  return Object.values(metadata).flatMap(
    (value) => keptPosted.safeParse(value).data?.summary.unresolved ?? [],
  ).length;
}

// Why what's there is wrong, whatever's been answered.
function wrongIn(world: World, expected: Expected): string | undefined {
  const { items, isSubmittedByHand = false } = expected;
  const pending = pendingIn(world);
  const posted = postedIn(world);
  const twice = items.find((item) => posted.filter((each) => each === item).length > 1);
  const there = postedSince(world, expected);
  const lost = items.find((item) => !pending.includes(item) && !there.includes(item));

  if (twice !== undefined) {
    return `${twice} is posted twice`;
  }

  if (lost !== undefined) {
    return `${lost} no longer pends, and isn't posted`;
  }

  if (posted.some((each) => attemptOf(each) !== undefined)) {
    return "everyone sees the mark";
  }

  if (world.resolved.length > 0 && !posted.includes("resolving")) {
    return "a thread's resolved, though its reply isn't posted";
  }

  return !isSubmittedByHand &&
    world.reviews.some((each) => each.isTheirs && (each.isDeleted || isSubmitted(each)))
    ? "what the user wrote on GitHub is deleted, or submitted"
    : undefined;
}

// Whether there's a review an attempt made that still pends, or something that's posted still does, or a
// thread it was to resolve isn't, and nothing says so.
function hasLeft(world: World, pending: readonly string[], items: readonly Item[]): boolean {
  const posted = new Set(postedIn(world));

  return (
    world.reviews.some((review) => isAttempted(review) && isPending(review)) ||
    items.some((item) => posted.has(item) && pending.includes(item)) ||
    (posted.has("resolving") && world.resolved.length + unresolvedIn(world) === 0)
  );
}

// Whether what's said to have come of the thread that one of the replies posted resolves is so.
function saysOfThread(
  { resolved, unresolved }: Extract<Posting, { kind: "posted" }>,
  said: readonly string[],
  world: World,
): boolean {
  const threads = said.filter((each) => each === "resolving").length;
  const told = resolved + unresolved.length;

  // Another can have resolved it, of which it says nothing.
  return (
    resolved <= world.resolved.length &&
    (told === threads || (told < threads && world.resolved.length > 0))
  );
}

// Why what's answered to posting is wrong, by the reviews made for the attempt that gave it.
function wrongPosting(
  came: Posting,
  made: readonly Review[],
  world: World,
  { isKeptAgain = false }: Expected,
): string | undefined {
  const pending = pendingIn(world);
  const there = made.filter((review) => !review.isDeleted && !review.isTheirs);

  if (came.kind !== "posted") {
    return there.length > 0 && !(came.kind === "stopped" && came.why === "unsettled")
      ? "it says nothing was posted, but there's a review"
      : undefined;
  }

  const posted = made.filter(isSubmitted);

  const said = posted.flatMap(({ comments }) =>
    comments.flatMap(({ body }) => (body === theirs ? [] : [body])),
  );

  if (posted.length === 0 || came.comments + came.replies !== said.length) {
    return "it says something else was posted";
  }

  if (!saysOfThread(came, said, world)) {
    return "it says something else came of a thread";
  }

  return !isKeptAgain && said.some((each) => pending.includes(each))
    ? "what it says was posted pends"
    : undefined;
}

// Why what's said to have come of an attempt is wrong, by the reviews that were made for it, or for any it
// can be. A review of the viewer's own that says the same on the same lines counts as posting it too.
function wrongCame(
  came: Settled["came"],
  made: readonly Review[],
  { reviews, resolved }: World,
): string | undefined {
  if (came?.kind === "nothing" && made.some(isSubmitted)) {
    return "it says that nothing got there, but a review did";
  }

  if (came?.kind === "posted" && came.resolved > resolved.length) {
    return "it says that a thread's resolved, but it isn't";
  }

  return came?.kind === "posted" &&
    !reviews.some(
      (review) =>
        isSubmitted(review) &&
        came.comments + came.replies ===
          review.comments.filter(({ body }) => body !== theirs).length &&
        came.hasMessage === (review.body !== ""),
    )
    ? "it says that something else got there"
    : undefined;
}

// Why what's answered is wrong, by whoever it's answered to.
function wrongAnswer(
  name: string,
  came: Came,
  world: World,
  expected: Expected,
): string | undefined {
  const pending = pendingIn(world);

  const made = world.reviews.filter(({ madeFor }) => madeFor === name);

  if ("isSettled" in came) {
    if (!came.isSettled || expected.isPostedLater === true) {
      return undefined;
    }

    return hasLeft(world, pending, expected.items)
      ? "it says it's settled, but something's left"
      : wrongCame(came.came, made.length > 0 ? made : world.reviews.filter(isAttempted), world);
  }

  return came.kind === "byHand" ? undefined : wrongPosting(came, made, world, expected);
}

// Why what there is in the end is wrong, with the last answer.
function wrongEnd(
  world: World,
  last: Came | undefined,
  { items, isPostedInTheEnd = false, isSettledInTheEnd = false }: Expected,
): string | undefined {
  const pending = pendingIn(world);

  if (isPostedInTheEnd && items.some((item) => pending.includes(item))) {
    return "something still pends";
  }

  return isSettledInTheEnd && !(last !== undefined && "isSettled" in last && last.isSettled)
    ? "it isn't settled"
    : undefined;
}

// Why what's reached is wrong, if it is: as something's posted twice, or cleared without being posted, or
// left pending for good, or as it's said that nothing's posted, or left, though something is, or can be
// yet.
export function wrongBy(expected: Expected): (reached: Reached<Came>) => string | undefined {
  // Most of what's reached is of the same worlds.
  const wrongs = new WeakMap<World, string | false>();

  return ({ world, ends, isOver }) => {
    const known = wrongs.get(world) ?? wrongIn(world, expected) ?? false;

    wrongs.set(world, known);

    if (known !== false) {
      return known;
    }

    const answers = [...ends].flatMap(([name, end]) => ("came" in end ? [{ name, ...end }] : []));

    for (const { name, came } of answers) {
      const why = wrongAnswer(name, came, world, expected);

      if (why !== undefined) {
        return `${why}, as ${name} answers ${JSON.stringify(came)}`;
      }
    }

    return isOver ? wrongEnd(world, answers.at(-1)?.came, expected) : undefined;
  };
}
