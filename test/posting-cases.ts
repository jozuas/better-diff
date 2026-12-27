import type { RpcOutput } from "@getpaseo/plugin";

import { postings } from "../server/posting";
import { repliesKept } from "../server/replies";
import { reviewsKept } from "../server/reviews";
import type { Input } from "../server/to-post";
import { inTurns } from "../server/workspace-metadata";
import { keepingReplies } from "../shared/kept-replies";
import { keeping } from "../shared/kept-review";
import { postReviewRpc, settlePostingRpc } from "../shared/posting";
import type { Posting } from "../shared/posting";
import { noReview } from "../shared/review";
import type { ReviewComment } from "../shared/review";
import type { Runner } from "./posting-checker";
import type { Asked } from "./posting-replay";
import { pullCommit } from "./posting-world";
import type { Hand, Happening, World } from "./posting-world";
import { replyOf } from "./replies";

// What came of what's run: of posting, or of settling, or that a user did something by hand.
export type Came = Posting | RpcOutput<typeof settlePostingRpc> | { kind: "byHand" };

const pullRequest = {
  number: 1,
  branch: "fix-login",
  base: "main",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

function commentOf(id: number, body: string): ReviewComment {
  return { path: "a.txt", side: "new", line: id, id, body };
}

function placeOf({ line }: ReviewComment): Input["comments"][number]["place"] {
  return { path: "a.txt", side: "RIGHT", line };
}

// What a review can have, by what each says.
const comments = [commentOf(1, "one"), commentOf(2, "other")];
const message = "message";

// The thread that one of the replies is to resolve, which nobody's written in since.
const toResolve = "to resolve";

const replies = [
  replyOf({ id: 1, body: "reply" }),
  replyOf({ id: 2, thread: toResolve, body: "resolving", resolves: ["their comment"] }),
];

export type Item = "one" | "other" | "reply" | "resolving" | "message";

type Given = Pick<Input, "comments" | "replies" | "message">;

function given(items: readonly Item[]): Given {
  return {
    comments: comments.flatMap((comment) =>
      items.some((item) => item === comment.body) ? [{ comment, place: placeOf(comment) }] : [],
    ),
    replies: replies.filter(({ body }) => items.some((item) => item === body)),
    message: items.includes("message") ? message : "",
  };
}

// What the workspace keeps as the items pend, with what the message says, where that's given.
function keeps(items: readonly Item[], says?: string): World["metadata"] {
  const review = given(items);

  return {
    ...keeping({
      review: {
        ...noReview,
        comments: review.comments.map(({ comment }) => comment),
        message: says ?? review.message,
      },
      taken: [],
    }),
    ...keepingReplies({ replies: [...review.replies], taken: [] }),
  };
}

// What there is as the items pend, and nothing's been posted.
export function pendingWorld(items: readonly Item[]): World {
  return { metadata: keeps(items), reviews: [], resolved: [], before: [], asMade: [] };
}

// Has the items pend here, in place of those that did, with what the message says, where that's given.
export function changesTo(items: readonly Item[], says?: string): Happening {
  return { to: "keep", patch: keeps(items, says) };
}

// Has a review of the user's own, posted on GitHub's page, say what the comments of the items do, on the
// same lines, of the commit.
export function repeats(items: readonly Item[], commit = pullCommit): Happening {
  const threads = given(items).comments.map(({ comment: { body }, place }) => ({ place, body }));

  return { to: "postThere", commit, threads };
}

// Does what a user does to the review they have pending on GitHub, on its own page.
export function there(does: Hand): Happening {
  return { to: "there", does };
}

// How long after the one before each stage starts: longer than GitHub can take to make a review.
const apart = 600_000;

const base = "b".repeat(40);

function inputOf(attempt: string, items: readonly Item[]): Input {
  return {
    ...given(items),
    attempt,
    directory: "/app",
    workspace: "w",
    pullRequest,
    head: pullCommit,
    base,
    reviewBase: null,
    hideWhitespace: false,
    verdict: "COMMENT",
  };
}

// A copy of the plugin of its own, started in a stage.
function copyOf(
  { reviews, resolve }: Asked,
  stage: number,
): Pick<ReturnType<typeof postings>, "post" | "settle"> {
  const { post, settle } = postings(inTurns(), {
    reviewsOf: () => reviews,
    placesOf: async ({ comments: placed }) => {
      const places = await Promise.resolve(
        placed.map(({ comment, place }) => ({ id: comment.id, place })),
      );

      return new Map(
        places.map(({ id: comment, place }) => [
          comment,
          { kind: "postable", place, isWhole: true },
        ]),
      );
    },
    keepPostedFrom: async () => {},
    resolve,
    now: () => stage * apart,
  });

  // As the RPCs' schemas give what's answered.
  return {
    post: async (...asks) => postReviewRpc.output.parse(await post(...asks)),
    settle: async (...asks) => settlePostingRpc.output.parse(await settle(...asks)),
  };
}

// Has a copy of the plugin post the items to the pull request in a stage. The name's its attempt's ID
// too, so it's in hexadecimal digits.
export function posts(name: string, items: readonly Item[], stage = 0): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const answer = await copyOf(asked, stage).post(inputOf(name, items), asked);

      return answer;
    },
  };
}

// Has a copy of the plugin settle what's left in a stage, and say what came of the attempt with the name,
// or of the first that's left.
export function settles(name: string, stage = 0, attempt: string | null = null): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const answer = await copyOf(asked, stage).settle(
        { workspace: "w", pullRequest, attempt },
        asked,
      );

      return answer;
    },
  };
}

// Has one copy of the plugin post the items in a stage, and settle what's left right after, and say what
// came of it.
export function postsAndSettles(name: string, items: readonly Item[], stage = 0): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const { post, settle } = copyOf(asked, stage);

      await post(inputOf(name, items), asked).catch(() => {});

      const answer = await settle({ workspace: "w", pullRequest, attempt: name }, asked);

      return answer;
    },
  };
}

// The same, with nothing going wrong with it.
export function surely(runner: Runner<Came>): Runner<Came> {
  return { ...runner, isReliable: true };
}

// Has another copy of the plugin, with its own turns, make a change to the review, and one to its
// replies, that change nothing: it keeps each as it was as it read it, and so what's been posted
// meanwhile pends again.
export function savesAgain(name: string): Runner<Came> {
  return {
    name,
    run: async ({ paseo }) => {
      const by = { workspace: "w", writer: name };
      const unmarks = { kind: "unmark" as const, paths: [] };
      const deletes = { kind: "delete" as const, id: 0 };

      await reviewsKept().change({ ...by, writes: [{ write: 1, changes: [unmarks] }] }, { paseo });
      await repliesKept().change({ ...by, writes: [{ write: 1, changes: [deletes] }] }, { paseo });

      return { kind: "byHand" };
    },
  };
}

// Has a user do each by hand, one after another.
export function byHand(name: string, ...does: Happening[]): Runner<Came> {
  return {
    name,
    isReliable: true,
    run: async ({ happen }) => {
      async function next([first, ...rest]: readonly Happening[]): Promise<Came> {
        if (first === undefined) {
          return { kind: "byHand" };
        }

        await happen(first);

        return next(rest);
      }

      const came = await next(does);

      return came;
    },
  };
}
