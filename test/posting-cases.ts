import { postings } from "../server/posting";
import { reviewsKept } from "../server/reviews";
import type { Input } from "../server/to-post";
import { inTurns } from "../server/workspace-metadata";
import { keepingReplies } from "../shared/kept-replies";
import { keeping } from "../shared/kept-review";
import type { Posting } from "../shared/posting";
import { noReview } from "../shared/review";
import type { ReviewComment } from "../shared/review";
import type { Runner } from "./posting-checker";
import type { Asked } from "./posting-replay";
import { pullCommit } from "./posting-world";
import type { World } from "./posting-world";
import { replyOf } from "./replies";

// What came of what's run: of posting, or of settling, or that a user did something by hand.
export type Came = Posting | { isSettled: boolean } | { kind: "byHand" };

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
const reply = replyOf({ id: 1, body: "reply" });
const message = "message";

export type Item = "one" | "other" | "reply" | "message";

type Given = Pick<Input, "comments" | "replies" | "message">;

function given(items: readonly Item[]): Given {
  return {
    comments: comments.flatMap((comment) =>
      items.some((item) => item === comment.body) ? [{ comment, place: placeOf(comment) }] : [],
    ),
    replies: items.includes("reply") ? [reply] : [],
    message: items.includes("message") ? message : "",
  };
}

// What there is as the items pend, and nothing's been posted.
export function pendingWorld(items: readonly Item[]): World {
  const review = given(items);

  return {
    metadata: {
      ...keeping({
        review: {
          ...noReview,
          comments: review.comments.map(({ comment }) => comment),
          message: review.message,
        },
        taken: [],
      }),
      ...keepingReplies({ replies: [...review.replies], taken: [] }),
    },
    reviews: [],
    before: [],
  };
}

// How long after the one before each stage starts: longer than GitHub can take to make a review.
const apart = 600_000;

const base = "b".repeat(40);

function inputOf(items: readonly Item[]): Input {
  return {
    ...given(items),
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

// A copy of the plugin of its own, started in a stage, and whose next attempt has the ID.
function copyOf({ reviews }: Asked, stage: number, id: string): ReturnType<typeof postings> {
  return postings(inTurns(), {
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
    now: () => stage * apart,
    newId: () => id,
  });
}

// Has a copy of the plugin post the items to the pull request in a stage. The name's its attempt's ID
// too, so it's in hexadecimal digits.
export function posts(name: string, items: readonly Item[], stage = 0): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const answer = await copyOf(asked, stage, name).post(inputOf(items), asked);

      return answer;
    },
  };
}

// Has a copy of the plugin settle what's left in a stage.
export function settles(name: string, stage = 0): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const answer = await copyOf(asked, stage, name).settle(
        { workspace: "w", pullRequest },
        asked,
      );

      return answer;
    },
  };
}

// Has one copy of the plugin post the items in a stage, and settle what's left right after.
export function postsAndSettles(name: string, items: readonly Item[], stage = 0): Runner<Came> {
  return {
    name,
    run: async (asked) => {
      const { post, settle } = copyOf(asked, stage, name);

      await post(inputOf(items), asked).catch(() => {});

      const answer = await settle({ workspace: "w", pullRequest }, asked);

      return answer;
    },
  };
}

// The same, with nothing going wrong with it.
export function surely(runner: Runner<Came>): Runner<Came> {
  return { ...runner, isReliable: true };
}

// Has another copy of the plugin, with its own turns, make a change to the review that changes nothing:
// it keeps the review as it was as it read it, and so what's been posted meanwhile pends again.
export function savesAgain(name: string): Runner<Came> {
  return {
    name,
    run: async ({ paseo }) => {
      const writes = [{ write: 1, changes: [{ kind: "unmark" as const, paths: [] }] }];

      await reviewsKept().change({ workspace: "w", writer: name, writes }, { paseo });

      return { kind: "byHand" };
    },
  };
}

// Does what a user does by hand, on GitHub's own page.
export function byHand(name: string, ...does: ("submits" | "adds")[]): Runner<Came> {
  return {
    name,
    isReliable: true,
    run: async ({ onPage }) => {
      if (does.includes("adds")) {
        await onPage({ to: "addThere" });
      }

      if (does.includes("submits")) {
        await onPage({ to: "submitThere", body: "" });
      }

      return { kind: "byHand" };
    },
  };
}
