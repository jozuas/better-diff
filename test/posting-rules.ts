import { z } from "zod";

import type { GitHubReviews, ViewerReview } from "../server/github-reviews";
import { attemptOf } from "../server/review-marker";
import type { Metadata } from "../shared/kept-review";
import type { Came } from "./posting-cases";
import type { Runner } from "./posting-checker";
import type { Asked } from "./posting-replay";
import { theirs } from "./posting-world";

type NotDone = Exclude<Awaited<ReturnType<GitHubReviews["remove"]>>, { kind: "done" }>;

// The rules that keep a review from being posted twice, or being lost.
export type Rule =
  | "each attempt has a key of its own"
  | "an attempt is kept before it asks GitHub for anything"
  | "the review's ID is kept before it's submitted"
  | "it's all read again once the review's there"
  | "another review pending stops it"
  | "an attempt started since stops it"
  | "what's posted stays known"
  | "a review's known by its mark"
  | "a review that's lost its mark is known by what it says"
  | "an error doesn't say that nothing was done"
  | "what the user adds to a review isn't touched"
  | "another copy's attempt is left alone at first"
  | "the threads left to resolve are kept";

const prefix = "better-diff.posting.";

// What stands between a copy of the plugin and what that asks, and leaves out a rule of its own.
interface Changes {
  // What it reads of the workspace's metadata, and has it keep.
  reads?: (metadata: Metadata, isMade: boolean) => Metadata;
  keeps?: (patch: Metadata) => Metadata;
  // What it sees of a list of the viewer's reviews, and of one of them.
  lists?: (reviews: ViewerReview[], isMade: boolean) => ViewerReview[];
  sees?: (review: ViewerReview) => ViewerReview;
  // What it's told of a change GitHub may not have made.
  told?: (came: NotDone) => NotDone;
}

function same<Value>(value: Value): Value {
  return value;
}

function withChanges(
  { paseo, reviews, resolve, happen }: Asked,
  { reads = same, keeps = same, lists = same, sees = same, told = same }: Changes,
): Asked {
  // Whether its review is there, and not submitted yet.
  let isMade = false;

  const changed: GitHubReviews = {
    mine: async () => {
      const mine = await reviews.mine();

      return mine.kind === "read" ? { ...mine, reviews: lists(mine.reviews, isMade) } : mine;
    },
    read: async (id) => {
      const read = await reviews.read(id);

      return read.kind === "read" && read.review !== null
        ? { ...read, review: sees(read.review) }
        : read;
    },
    create: async (...given) => {
      const came = await reviews.create(...given);

      isMade = came.kind === "done";

      return came.kind === "done" ? came : told(came);
    },
    reply: async (...given) => {
      const came = await reviews.reply(...given);

      return came.kind === "done" ? came : told(came);
    },
    submit: async (...given) => {
      isMade = false;

      const came = await reviews.submit(...given);

      return came.kind === "done" ? came : told(came);
    },
    remove: async (id) => {
      const came = await reviews.remove(id);

      return came.kind === "done" ? came : told(came);
    },
  };

  return {
    happen,
    resolve,
    reviews: changed,
    paseo: {
      workspaces: {
        ref: (workspace) => {
          const { refresh, setMetadata } = paseo.workspaces.ref(workspace);

          return {
            refresh: async () => {
              const found = await refresh();

              return { metadata: reads(found?.metadata ?? {}, isMade) };
            },
            setMetadata: async (patch) => {
              await setMetadata({ ...keeps(patch) });
            },
          };
        },
      },
    },
  };
}

// The metadata, or a patch of it, with each of the attempts in it as given, but for those of which it's
// none.
function withAttempts(
  metadata: Metadata,
  now: (id: string, attempt: Metadata[string]) => [string, Metadata[string]] | undefined,
): Metadata {
  return Object.fromEntries(
    Object.entries(metadata).flatMap(([key, value]) => {
      if (!key.startsWith(prefix)) {
        return [[key, value]];
      }

      const attempt = now(key.slice(prefix.length), value);

      return attempt === undefined ? [] : [[`${prefix}${attempt[0]}`, attempt[1]]];
    }),
  );
}

const attempts = z.looseObject({ state: z.string(), review: z.string().nullish() });

function isStarting(attempt: Metadata[string]): boolean {
  const { state, review } = attempts.parse(attempt);

  return state === "started" && review === null;
}

function withoutTheirs(review: ViewerReview): ViewerReview {
  return { ...review, comments: review.comments.filter(({ body }) => body !== theirs) };
}

function unmarked(review: ViewerReview): ViewerReview {
  return { ...review, body: "" };
}

function emptied(review: ViewerReview): ViewerReview {
  return { ...review, comments: [] };
}

// Long before the checker's time, which starts at 0.
const longAgo = -86_400_000;

// What leaves out each, of a copy whose attempt has the ID.
const leavingOut: Record<Rule, (id: string) => Changes> = {
  "each attempt has a key of its own": (id) => ({
    reads: (metadata) => withAttempts(metadata, (_, attempt) => [id, attempt]),
    keeps: (patch) => withAttempts(patch, (_, attempt) => ["0", attempt]),
  }),
  "an attempt is kept before it asks GitHub for anything": () => ({
    keeps: (patch) =>
      withAttempts(patch, (id, attempt) =>
        attempt !== null && isStarting(attempt) ? undefined : [id, attempt],
      ),
  }),
  "the review's ID is kept before it's submitted": () => ({
    keeps: (patch) =>
      withAttempts(patch, (id, attempt) => [
        id,
        attempt === null || attempts.parse(attempt).state === "posted"
          ? attempt
          : { ...z.record(z.string(), z.json()).parse(attempt), review: null },
      ]),
  }),
  "it's all read again once the review's there": (id) => {
    let before: Metadata = {};

    return {
      reads: (metadata, isMade) => {
        before = isMade ? before : metadata;

        return before;
      },
      lists: (reviews, isMade) =>
        isMade ? reviews.filter(({ body }) => attemptOf(body) === id) : reviews,
    };
  },
  "another review pending stops it": (id) => ({
    lists: (reviews, isMade) =>
      isMade
        ? reviews.filter(({ state, body }) => state !== "PENDING" || attemptOf(body) === id)
        : reviews,
  }),
  "an attempt started since stops it": () => {
    let known = new Set<string>();

    return {
      reads: (metadata, isMade) => {
        known = isMade ? known : new Set(Object.keys(metadata));

        return Object.fromEntries(Object.entries(metadata).filter(([key]) => known.has(key)));
      },
    };
  },
  "what's posted stays known": () => ({
    keeps: (patch) =>
      withAttempts(patch, (id, attempt) => [
        id,
        attempt !== null && attempts.parse(attempt).state === "posted" ? null : attempt,
      ]),
  }),
  "a review's known by its mark": () => ({
    lists: (reviews) =>
      reviews.map((review) => (attemptOf(review.body) === undefined ? review : unmarked(review))),
  }),
  "a review that's lost its mark is known by what it says": () => ({
    lists: (reviews) =>
      reviews.map((review) => (review.state === "PENDING" ? review : emptied(review))),
  }),
  "an error doesn't say that nothing was done": () => ({
    told: ({ failure }) => ({ kind: "notDone", failure }),
  }),
  "what the user adds to a review isn't touched": () => ({
    lists: (reviews) => reviews.map(withoutTheirs),
    sees: withoutTheirs,
  }),
  "another copy's attempt is left alone at first": (id) => ({
    reads: (metadata) =>
      withAttempts(metadata, (other, attempt) => [
        other,
        other === id ? attempt : { ...z.record(z.string(), z.json()).parse(attempt), at: longAgo },
      ]),
  }),
  "the threads left to resolve are kept": () => ({
    keeps: (patch) =>
      withAttempts(patch, (id, attempt) => [
        id,
        attempt !== null && attempts.parse(attempt).state === "posted"
          ? { ...z.record(z.string(), z.json()).parse(attempt), resolves: null }
          : attempt,
      ]),
  }),
};

// The runner, of a copy of the plugin, without the rule.
export function without(rule: Rule, runner: Runner<Came>): Runner<Came> {
  return {
    ...runner,
    run: async (asked) => {
      const came = await runner.run(withChanges(asked, leavingOut[rule](runner.name)));

      return came;
    },
  };
}
