import type { GitHubFailure } from "../shared/github";
import type { Posting } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { hasNothingElse, postedIn, reviewMadeBy } from "./attempt-contents";
import type { Contents } from "./attempt-contents";
import { hasPosted, resolvingIn, startedIn } from "./attempts";
import type { Finished, PostingOn, Started } from "./attempts";
import { endedOf } from "./attempts-told";
import { finish, resolveEach } from "./finishing";
import type { Resolves } from "./finishing";
import type { GitHubReviews, ViewerReview } from "./github-reviews";

// How long after an attempt starts GitHub can still make its review, in milliseconds, as where it was
// just asked to as the plugin's server stopped, and another copy of the plugin can still be posting it:
// longer than gh waits for its answers.
const patience = 120_000;

// How long one whose review was never found is kept all the same, for the review to be known by, should
// it be there after all.
const longest = 86_400_000;

// What posting asks beside the workspace.
export interface Around extends Resolves {
  // The viewer's reviews of a pull request on GitHub.
  reviewsOf: (pullRequest: Pick<PullRequest, "host" | "repository" | "number">) => GitHubReviews;
  // The time, in milliseconds since 1970.
  now: () => number;
  // The IDs of the attempts this server started, each of which is over by the time it settles any.
  own: ReadonlySet<string>;
}

type Stopped = Extract<Posting, { kind: "stopped" }>;

export function stopped(why: Stopped["why"], url: string | null = null): Stopped {
  return { kind: "stopped", why, url };
}

// That an attempt can't be settled, or taken back, yet: why nothing's posted then, and why GitHub couldn't
// be asked what came of it, where that's what keeps it from being.
interface Stuck {
  kind: "stuck";
  stop: Stopped;
  failure: GitHubFailure | undefined;
}

function stuck(stop: Stopped, failure?: GitHubFailure): Stuck {
  return { kind: "stuck", stop, failure };
}

// What became of the review an attempt made: it was posted, or pends with something else in it too,
// which isn't Better Diff's to delete, or pends with nothing else, or it isn't there.
type Fate =
  | { kind: "posted"; review: ViewerReview }
  | { kind: "theirs"; review: ViewerReview }
  | { kind: "ours" }
  | { kind: "none" };

// Or why GitHub doesn't say.
async function fateOf(
  reviews: GitHubReviews,
  id: string,
  attempt: Started,
  made: string,
): Promise<Fate | GitHubFailure> {
  const read = await reviews.read(made);

  if (read.kind !== "read") {
    return read;
  }

  const { review } = read;

  if (review === null) {
    return { kind: "none" };
  }

  if (review.state !== "PENDING") {
    return { kind: "posted", review };
  }

  return hasNothingElse(review, id, attempt) ? { kind: "ours" } : { kind: "theirs", review };
}

// Deletes the review if it still pends, with nothing else in it, and gives what became of it. GitHub
// refuses to delete one that's been posted, so that's whichever of the two it did first.
async function removed(
  reviews: GitHubReviews,
  id: string,
  attempt: Started,
  made: string,
): Promise<Fate | GitHubFailure> {
  const before = await fateOf(reviews, id, attempt, made);

  if (before.kind !== "ours") {
    return before;
  }

  const { kind } = await reviews.remove(made);

  if (kind === "done") {
    return { kind: "none" };
  }

  const after = await fateOf(reviews, id, attempt, made);

  return after;
}

// What came of taking back an attempt: nothing was posted, nor is there anything left of it, or some of
// it was posted all the same, or why it can't be taken back.
type TakenBack =
  | { kind: "none" }
  | { kind: "posted"; url: string; posted: Contents; came: Finished }
  | Stuck;

// Deletes the review the attempt made, by GitHub's ID, unless it's been posted meanwhile, as by whoever
// came upon it on GitHub's own page, and has the workspace keep what became of it, with what stopped it
// from being posted, if that's known, and the threads resolved that the replies posted are to.
export async function takeBack(
  reviews: GitHubReviews,
  on: PostingOn,
  around: Resolves,
  id: string,
  attempt: Started,
  made: string,
  stop?: Posting,
): Promise<TakenBack> {
  const fate = await removed(reviews, id, attempt, made);

  if (fate.kind === "none") {
    await on.keep(id, endedOf(attempt, stop));

    return fate;
  }

  if (fate.kind === "posted") {
    const posted = postedIn(fate.review, attempt);

    const came = await finish(on, around, id, attempt, posted);

    return { kind: "posted", url: fate.review.url, posted, came };
  }

  if (fate.kind === "theirs") {
    return stuck(stopped("pending", fate.review.url));
  }

  return stuck(stopped("unsettled"), fate.kind === "ours" ? undefined : fate);
}

// Settles an attempt, and says why it can't be, if it can't. Another server's isn't touched while it
// can still be posting its review, as from another copy of the plugin on the host.
async function settle(
  on: PostingOn,
  around: Around,
  id: string,
  attempt: Started,
): Promise<Stuck | undefined> {
  const { reviewsOf, now, own } = around;
  const age = now() - attempt.at;

  if (age < patience && !own.has(id)) {
    return stuck(stopped("unsettled"));
  }

  const reviews = reviewsOf(attempt.pullRequest);
  let made = attempt.review;

  if (made === null) {
    const mine = await reviews.mine();

    if (mine.kind !== "read") {
      return stuck(stopped("unsettled"), mine);
    }

    made = reviewMadeBy(mine.reviews, id, attempt)?.id ?? null;
  }

  if (made !== null) {
    const end = await takeBack(reviews, on, around, id, attempt, made);

    return end.kind === "stuck" ? end : undefined;
  }

  if (age > longest) {
    await on.keep(id, endedOf(attempt));
  }

  return age < patience ? stuck(stopped("unsettled")) : undefined;
}

// What settling comes to: the first attempt that can't be settled yet, or nothing once they all are, and
// the ID of the first there was to settle, if any.
interface Settling {
  left: Stuck | undefined;
  first: string | null;
}

// Settles what the attempts to post the workspace's review left where they stopped in between, one
// after another: has what was posted no longer pend, though it pends again, resolves the threads its
// replies are to, and deletes what wasn't posted from GitHub.
export async function settleAll(on: PostingOn, around: Around): Promise<Settling> {
  const now = await on.read();
  const started = startedIn(now.attempts);
  const resolving = resolvingIn(now.attempts);

  if (hasPosted(now)) {
    await on.clearAll();
  }

  await resolveEach(on, around, resolving);

  async function next([first, ...rest]: [string, Started][]): Promise<Stuck | undefined> {
    if (first === undefined) {
      return undefined;
    }

    const left = await settle(on, around, ...first);

    return left ?? next(rest);
  }

  return { left: await next(started), first: [...resolving, ...started][0]?.[0] ?? null };
}
