import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { hash } from "./comparison";
import { hideWhitespace } from "./diff";
import { gitHubFailure, pullSide } from "./github";
import { pullRequest } from "./pull-request";
import { reply } from "./replies";
import { mergeBase, reviewComment } from "./review";

const lineNumber = z.int().positive();

// Where a comment goes on the pull request, by the path that has the file at.
const place = z.object({
  path: z.string(),
  side: pullSide,
  line: lineNumber,
  // The first of its lines, where it's on several.
  start: z.object({ line: lineNumber, side: pullSide }).exactOptional(),
});

export type PullPlace = z.infer<typeof place>;

// Why a comment can't be posted: neither of its file's diffs has its line now, or they can't be read,
// its line isn't committed, or isn't pushed, the pull request had it until it was rewritten on GitHub, or
// has changed it since, or was merged without it, the pull request's base doesn't have it, the pull
// request's diff doesn't show it, or it's posted already.
const unpostable = z.enum([
  "gone",
  "unread",
  "uncommitted",
  "unpushed",
  "rewritten",
  "changed",
  // Stryker disable next-line StringLiteral: only the client gives it, so no answer of the server's is read with it.
  "merged",
  "notInBase",
  "outside",
  "posted",
]);

export type Unpostable = z.infer<typeof unpostable>;

const commentPlace = z.discriminatedUnion("kind", [
  // Where it goes, and whether that's all of its lines, rather than only the last of them.
  z.object({ kind: z.literal("postable"), place, isWhole: z.boolean() }),
  z.object({ kind: z.literal("not"), why: unpostable }),
]);

export type CommentPlace = z.infer<typeof commentPlace>;

const reviewed = {
  directory: z.string(),
  // The pull request's commits, as its threads were read with.
  head: hash,
  base: hash,
  // Where the review has the branch leave its base: none where it has no base.
  reviewBase: mergeBase.nullable(),
  hideWhitespace,
};

// Where each of the comments goes on the pull request, or why it can't, by git alone. None while the
// pull request's commits aren't here.
export const commentPlacesRpc = defineRpc({
  name: "review.places",
  input: z.object({ ...reviewed, comments: z.array(reviewComment).readonly() }),
  // By the comment's id.
  output: z.object({ places: z.array(z.tuple([z.int(), commentPlace])).nullable() }),
});

export const verdict = z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]);

export type Verdict = z.infer<typeof verdict>;

// A thread that a reply posted was to resolve, and isn't known to have been, by GitHub's ID, and why:
// someone else has written in it since the reply was, by their name, or what GitHub says.
const notResolved = z.object({
  thread: z.string(),
  why: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("written"), by: z.string().nullable() }),
    ...gitHubFailure.options,
  ]),
});

export type NotResolved = z.infer<typeof notResolved>;

// Tells an attempt to post a review apart from every other: the view gives each one of its own, by which
// it can ask later what came of it.
const attemptId = z.string().regex(/^[\da-f-]+$/u);

// What's been written in the message since it was posted, where anything was: more after what it said, which
// alone no longer pends, or it was changed otherwise, and all of it still does.
const since = z.enum(["added", "changed"]).exactOptional();

// What an attempt posted, with what verdict, and of the threads its replies were to resolve, how many it
// did, and which aren't resolved.
export const postedSummary = z.object({
  verdict,
  comments: z.int(),
  replies: z.int(),
  hasMessage: z.boolean(),
  since,
  resolved: z.int(),
  unresolved: z.array(notResolved),
});

// Why nothing was posted.
const unposted = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("stopped"),
    why: z.enum([
      // the viewer has a review pending on GitHub, which Better Diff didn't make here,
      "pending",
      // another client, or copy of Better Diff, is posting it, or has,
      "elsewhere",
      // the pull request's commits aren't here, and couldn't be fetched,
      "missing",
      // what's posted would no longer be what the view showed, as once someone's pushed,
      "changed",
      // or as the review itself is another than the one it's asked to post, as once it's edited, or sent to
      // an agent, in another window,
      "edited",
      // whether it was posted, or an earlier try was, can't be told yet, as where GitHub stopped
      // answering, or gh was signed out, in between,
      "unsettled",
      // or GitHub refuses to be posted to so fast.
      "tooFast",
    ]),
    url: z.string().nullable(),
  }),
  // GitHub couldn't be asked, or refused, and certainly nothing was posted.
  ...gitHubFailure.options,
]);

export type Unposted = z.infer<typeof unposted>;

// What came of posting a review.
const posting = z.discriminatedUnion("kind", [
  // Posted, with its page. What was posted no longer pends once this is answered.
  z.object({
    kind: z.literal("posted"),
    url: z.string(),
    comments: z.int(),
    replies: z.int(),
    // Why each of the others given wasn't.
    left: z.array(unpostable),
    since,
    // How many threads the replies posted had resolved, and those they were to, but aren't.
    resolved: z.int(),
    unresolved: z.array(notResolved),
  }),
  ...unposted.options,
]);

export type Posting = z.infer<typeof posting>;

// Posts the comments, at the places the view showed they go, and the replies, as one review, once,
// however often it's asked to, has them no longer pend, and then resolves the threads the replies are
// to resolve.
export const postReviewRpc = defineRpc({
  name: "review.post",
  input: z.object({
    ...reviewed,
    workspace: z.string(),
    pullRequest,
    attempt: attemptId,
    comments: z.array(z.object({ comment: reviewComment, place })).readonly(),
    replies: z.array(reply).readonly(),
    message: z.string(),
    verdict,
  }),
  output: posting,
});

// What came of an attempt that posted nothing: that, and why, where that's known, or that it's another
// attempt's to say, as where that has posted the same, or approved, at the same moment.
export const cameOfNone = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("nothing"), why: unposted.exactOptional() }),
  z.object({ kind: z.literal("another") }),
]);

// What came of an attempt, once that's known.
const came = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("posted"), ...postedSummary.shape }),
  ...cameOfNone.options,
]);

export type Came = z.infer<typeof came>;

// The pull request that an attempt is to.
export const postedTo = pullRequest.pick({ host: true, repository: true, number: true });

export type PostedTo = z.infer<typeof postedTo>;

// Settles what posting reviews from the workspace left where it stopped in between: has what was
// posted no longer pend, and deletes what wasn't from GitHub. Answers whether there's nothing left, and
// if so, what came of the attempt asked about, or with none, of the first that nobody's been told what
// came of, if there's one, or else which it is that's to be asked about next. Asked about one that's being posted, it answers once that's over, and asked about none
// meanwhile, at once, with which it is.
export const settlePostingRpc = defineRpc({
  name: "review.settle",
  input: z.object({ workspace: z.string(), pullRequest, attempt: attemptId.nullable() }),
  output: z.discriminatedUnion("isSettled", [
    z.object({
      isSettled: z.literal(true),
      came: came.nullable(),
      // Which attempt that is, if there's one, and the pull request that was to, where that's known.
      attempt: attemptId.exactOptional(),
      pullRequest: postedTo.exactOptional(),
    }),
    z.object({
      isSettled: z.literal(false),
      attempt: attemptId.nullable(),
      // Why, where that's known: one's being posted, or GitHub couldn't be asked what came of one.
      why: z
        .discriminatedUnion("kind", [
          z.object({ kind: z.literal("posting") }),
          ...gitHubFailure.options,
        ])
        .exactOptional(),
    }),
  ]),
});

// Has a workspace keep that whoever has its panel open has been told what came of an attempt, so that it
// isn't told again.
export const postingToldRpc = defineRpc({
  name: "review.told",
  input: z.object({ workspace: z.string(), attempt: attemptId }),
  output: z.object({}),
});
