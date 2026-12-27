import { isDeepStrictEqual } from "node:util";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { GitHubFailure } from "../shared/github";
import type { CommentPlace, Posting, settlePostingRpc } from "../shared/posting";
import { isReady, reviewMadeBy } from "./attempt-contents";
import { cameOf, postingOn, startedIn } from "./attempts";
import type { Attempts, Finished, PostingOn, Started } from "./attempts";
import { placeComments } from "./comment-places";
import { finish } from "./finishing";
import { gitHubReviews, isTooFast } from "./github-reviews";
import type { GitHubReviews, ViewerReview } from "./github-reviews";
import { keepPostedFrom } from "./posted-from";
import { fetchCommits } from "./pull-commits";
import { resolveSeen } from "./resolve-thread";
import { attemptOf, markerOf } from "./review-marker";
import { settleAll, stopped, takeBack } from "./settling";
import type { Around as AroundSettling } from "./settling";
import { isPending, isStillPending, itemsOf, saysNothing, toPost } from "./to-post";
import type { Input, ToPost } from "./to-post";
import { inTurns } from "./workspace-metadata";
import type { Host, InTurn } from "./workspace-metadata";

// What posting asks beside the workspace.
export interface Around extends Omit<AroundSettling, "own"> {
  // Where the comments given go on the pull request, by their IDs, once its commits are here: none
  // where they can't be.
  placesOf: (input: Input) => Promise<ReadonlyMap<number, CommentPlace> | null>;
  // Keeps what's in the directory for whoever posts the review with GitHub's ID to have read.
  keepPostedFrom: (directory: string, review: string) => Promise<void>;
}

async function placesOf(input: Input): Promise<ReadonlyMap<number, CommentPlace> | null> {
  const { directory, pullRequest, head, base, comments } = input;

  await fetchCommits(directory, pullRequest, [head, base]);

  const { places } = await placeComments({
    ...input,
    comments: comments.map(({ comment }) => comment),
  });

  return places && new Map(places);
}

const real: Around = {
  reviewsOf: (pullRequest) => gitHubReviews(pullRequest),
  placesOf,
  keepPostedFrom,
  resolve: resolveSeen,
  now: () => Date.now(),
};

// Why nothing's posted, by what GitHub says.
function failed(failure: GitHubFailure): Posting {
  return isTooFast(failure) ? stopped("tooFast") : failure;
}

// Why nothing's posted, where the comments don't all go where the view showed they do.
async function misplaced(input: Input, places: Around["placesOf"]): Promise<Posting | undefined> {
  const now = await places(input);

  if (now === null) {
    return stopped("missing");
  }

  const isAsShown = input.comments.every(({ comment, place }) => {
    const at = now.get(comment.id);

    return isDeepStrictEqual(at, { ...at, kind: "postable", place });
  });

  return isAsShown ? undefined : stopped("changed");
}

// The same, with the IDs of the attempts the server's started.
interface AroundServer extends Around {
  own: Set<string>;
}

// An attempt to post a review.
interface Trying {
  reviews: GitHubReviews;
  on: PostingOn;
  around: AroundServer;
  id: string;
  // As the workspace keeps it.
  attempt: Started;
  review: ToPost;
  // The attempts the workspace kept before it.
  before: Attempts;
}

// Has GitHub start the review, with every comment, and the attempt's mark for its text, and gives it,
// or why there's none. Where GitHub fails to say whether it did, it's looked for by the mark.
async function start({
  reviews,
  on,
  id,
  attempt: { commit },
  review: { comments },
}: Trying): Promise<{ made: ViewerReview } | { stop: Posting }> {
  const came = await reviews.create(
    commit,
    markerOf(id),
    comments.map(({ comment: { body }, place }) => ({ place, body })),
  );

  if (came.kind === "done") {
    return { made: came.review };
  }

  if (came.kind === "notDone") {
    await on.keep(id, null);

    return { stop: failed(came.failure) };
  }

  const mine = await reviews.mine();

  const found =
    mine.kind === "read" ? mine.reviews.find(({ body }) => attemptOf(body) === id) : undefined;

  return found === undefined ? { stop: stopped("unsettled") } : { made: found };
}

// Adds the replies to the review, one after another, and says why nothing's posted once one isn't
// known to be added. It isn't sent again, as GitHub can still add one it gave no answer to.
async function addReplies(
  reviews: GitHubReviews,
  made: string,
  [first, ...rest]: ToPost["replies"],
): Promise<Posting | undefined> {
  if (first === undefined) {
    return undefined;
  }

  const came = await reviews.reply(made, first.thread, first.body);

  return came.kind === "done" ? addReplies(reviews, made, rest) : failed(came.failure);
}

// Why the review isn't to be submitted, though it's been made, by all there is to read once it has:
// first what the workspace keeps, where each attempt says it's started before it reads what others
// have, and then GitHub.
async function outdated(
  { reviews, on, id, attempt, review, before }: Trying,
  made: string,
): Promise<Posting | undefined> {
  const now = await on.read();
  const others = new Map([...now.attempts].filter(([each]) => each !== id));

  if (!isDeepStrictEqual(others, before)) {
    return stopped("elsewhere");
  }

  if (!isStillPending(now, review, attempt.pullRequest)) {
    return stopped("edited");
  }

  const mine = await reviews.mine();

  if (mine.kind !== "read") {
    return failed(mine);
  }

  const own = mine.reviews.find((each) => each.id === made);

  // There was none before it was started, so whatever started another did so since.
  if (mine.reviews.some((each) => each !== own && each.state === "PENDING")) {
    return stopped("elsewhere");
  }

  // The review of an attempt before it, which wasn't there as this one started.
  const isLate = startedIn(before).some(
    ([each, one]) => reviewMadeBy(mine.reviews, each, one) !== undefined,
  );

  if (isLate) {
    return stopped("unsettled");
  }

  return own !== undefined && isReady(own, id, attempt) ? undefined : stopped("changed");
}

// Keeps what's here to have been read by whoever posts the review. It's posted all the same where that
// can't be kept, as with no room left on the disk.
async function keepRead(around: Around, { directory }: Input, review: string): Promise<void> {
  await around.keepPostedFrom(directory, review).catch(() => {});
}

// Has the review say all it's to say, and submits it, once nothing says it isn't to be, and says why
// it isn't known to be posted, unless it is.
async function submit(trying: Trying, made: string, input: Input): Promise<Posting | undefined> {
  const { reviews, on, around, id, attempt, review } = trying;

  await on.keep(id, { ...attempt, review: made });
  await keepRead(around, input, made);

  const stop = (await addReplies(reviews, made, review.replies)) ?? (await outdated(trying, made));

  if (stop !== undefined) {
    return stop;
  }

  const came = await reviews.submit(made, input.verdict, review.said);

  return came.kind === "done" ? undefined : failed(came.failure);
}

function posted(
  url: string,
  { comments, replies }: Record<"comments" | "replies", readonly unknown[]>,
  { left }: ToPost,
  came: Finished,
): Posting {
  return {
    kind: "posted",
    url,
    comments: comments.length,
    replies: replies.length,
    left,
    ...came,
  };
}

// Whether the last the viewer said of the pull request, but for comments, is that they approve of it at
// the commit, by their reviews of it.
function approvalOf(reviews: readonly ViewerReview[], commit: string): ViewerReview | undefined {
  const last = reviews.findLast(({ state }) => state !== "COMMENTED");

  return last?.state === "APPROVED" && last.commit === commit ? last : undefined;
}

async function tryToPost(trying: Trying, input: Input): Promise<Posting> {
  const { reviews, on, around, id, attempt, review } = trying;

  await on.keep(id, attempt);

  const started = await start(trying);

  if ("stop" in started) {
    return started.stop;
  }

  const { id: made, url } = started.made;
  let stop: Posting | undefined;

  try {
    stop = await submit(trying, made, input);
  } catch (error) {
    await takeBack(reviews, on, around, id, attempt, made);

    throw error;
  }

  if (stop === undefined) {
    return posted(url, attempt, review, await finish(on, around, id, attempt, attempt));
  }

  const end = await takeBack(reviews, on, around, id, attempt, made);

  if (end.kind === "stuck") {
    return end.stop;
  }

  return end.kind === "posted" ? posted(end.url, end.posted, review, end.came) : stop;
}

async function post(on: PostingOn, around: AroundServer, input: Input): Promise<Posting> {
  const { pullRequest, head, verdict, attempt: id } = input;
  const { left } = await settleAll(on, around);

  if (left !== undefined) {
    return left.stop;
  }

  const kept = await on.read();
  const review = toPost(input, kept.attempts);
  const isBare = saysNothing(review);

  if (isBare && verdict !== "APPROVE") {
    return stopped(review.left.length === 0 ? "edited" : "elsewhere");
  }

  if (!isPending(kept, review, pullRequest)) {
    return stopped("edited");
  }

  const moved = await misplaced({ ...input, comments: review.comments }, around.placesOf);

  if (moved !== undefined) {
    return moved;
  }

  const reviews = around.reviewsOf(pullRequest);
  const mine = await reviews.mine();

  if (mine.kind !== "read") {
    return mine;
  }

  const pending = mine.reviews.find(({ state }) => state === "PENDING");

  if (pending !== undefined) {
    return stopped("pending", pending.url);
  }

  const approval = isBare ? approvalOf(mine.reviews, head) : undefined;

  if (approval !== undefined) {
    await keepRead(around, input, approval.id);

    return posted(approval.url, review, review, { resolved: 0, unresolved: [] });
  }

  const { host, repository, number } = pullRequest;

  around.own.add(id);

  const trying: Trying = {
    reviews,
    on,
    around,
    id,
    attempt: {
      state: "started",
      at: around.now(),
      pullRequest: { host, repository, number },
      commit: head,
      verdict,
      last: mine.reviews.at(-1)?.id ?? null,
      review: null,
      ...itemsOf(review),
    },
    review,
    before: kept.attempts,
  };

  const answer = await tryToPost(trying, input);

  return answer;
}

type Post = (input: Input, context: { paseo: Host }) => Promise<Posting>;

type Settled = RpcOutput<typeof settlePostingRpc>;

type Settle = (
  input: RpcInput<typeof settlePostingRpc>,
  context: { paseo: Host },
) => Promise<Settled>;

// Settles what the attempts left, and says what came of the one asked about, or with none, of the first
// of those left, unless it's still kept as it was, as one that's over is for a while.
async function settleLeft(
  on: PostingOn,
  around: AroundServer,
  asked: string | null,
): Promise<Settled> {
  const { left, first } = await settleAll(on, around);

  if (left !== undefined) {
    const { failure } = left;

    return { isSettled: false, attempt: asked ?? first, ...(failure && { why: failure }) };
  }

  const { attempts } = await on.read();
  const isKept = startedIn(attempts).some(([id]) => id === first);
  const about = asked ?? (isKept ? null : first);

  return { isSettled: true, came: about === null ? null : cameOf(attempts, about) };
}

// What posts the reviews of the host's workspaces to their pull requests.
interface Postings {
  // Posts a workspace's review, once those posted from it before are, or aren't. Fails where the host
  // hasn't the workspace, or stops answering, after which whether it was posted isn't known until it's
  // settled.
  post: Post;
  // Settles what posting a workspace's reviews left where it stopped in between, once none is being
  // posted from it, though that one is, asked about none, is answered at once.
  settle: Settle;
}

// Has a workspace keep what's posted in turn with whatever else changes the review and its replies.
export function postings(inTurn: InTurn, around: Around = real): Postings {
  const oneAtATime = inTurns();
  const aroundServer = { ...around, own: new Set<string>() };
  // The workspace of each attempt being made, or waiting its turn, by its ID.
  const underWay = new Map<string, string>();

  return {
    post: async (input, { paseo }) => {
      underWay.set(input.attempt, input.workspace);

      try {
        return await oneAtATime(input.workspace, async () => {
          const came = await post(postingOn(paseo, input.workspace, inTurn), aroundServer, input);

          return came;
        });
      } finally {
        underWay.delete(input.attempt);
      }
    },
    settle: async ({ workspace, attempt }, { paseo }) => {
      const [posting] = [...underWay].find(([, of]) => of === workspace) ?? [];

      if (attempt === null && posting !== undefined) {
        return { isSettled: false, attempt: posting, why: { kind: "posting" } };
      }

      const settled = await oneAtATime(workspace, async () => {
        const answer = await settleLeft(postingOn(paseo, workspace, inTurn), aroundServer, attempt);

        return answer;
      });

      return settled;
    },
  };
}
