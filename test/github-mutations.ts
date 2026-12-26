import { z } from "zod";

import { Thing } from "./github-answers";
import {
  addComment,
  deleteReview,
  refuseLocked,
  startReview,
  submitReview,
} from "./github-reviews";
import { draftThread, readBranches, Refusal } from "./github-state";
import type { Next, Pull, Review, Thread } from "./github-state";
import type { View } from "./github-view";
import type { Variables } from "./graphql";

const echoed = { clientMutationId: z.string().nullish() };

// How many comments a review has that takes GitHub longer to make than it gives a request.
const many = 50;

// What each mutation takes, but for what Better Diff has no use for, as an event that publishes a
// review as it's started.
const inputs = {
  addPullRequestReview: z.strictObject({
    ...echoed,
    pullRequestId: z.string(),
    commitOID: z.string().nullish(),
    body: z.string().nullish(),
    threads: z
      .array(
        draftThread.transform((draft) => ({
          ...draft,
          subjectType: "LINE" as const,
          resolvedBy: null,
          hidden: null,
        })),
      )
      .nullish()
      .transform((threads) => threads ?? []),
  }),
  addPullRequestReviewThreadReply: z.strictObject({
    ...echoed,
    pullRequestReviewThreadId: z.string(),
    pullRequestReviewId: z.string().nullish(),
    body: z.string(),
  }),
  submitPullRequestReview: z.strictObject({
    ...echoed,
    pullRequestReviewId: z.string(),
    event: z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]),
    body: z.string().nullish(),
  }),
  deletePullRequestReview: z.strictObject({ ...echoed, pullRequestReviewId: z.string() }),
  resolveReviewThread: z.strictObject({ ...echoed, threadId: z.string() }),
};

type Echoed = z.output<z.ZodObject<typeof echoed>>;

// What a mutation answers with, `clientMutationId` as it was given.
function payloadOf(
  mutation: string,
  { clientMutationId = null }: Echoed,
  fields: Thing["fields"],
  asked: Thing["asked"] = {},
): Thing {
  return new Thing(`${mutation}Payload`, { clientMutationId, ...fields }, asked);
}

// The node with the ID, where there's one.
function known<T>(id: string, node: T | undefined): T {
  if (node === undefined) {
    throw new Refusal("NOT_FOUND", `Could not resolve to a node with the global id of '${id}'`);
  }

  return node;
}

interface Found<T> {
  pull: Pull;
  found: T;
}

// GitHub, as someone who's signed in asks it by a node's id.
export interface Nodes {
  pull: (id: string) => Pull;
  review: (id: string) => Found<Review>;
  thread: (id: string) => Found<Thread>;
  // Of any of them.
  node: (id: string) => Thing;
}

export function nodesOf(pulls: readonly Pull[], view: View): Nodes {
  function found<T>(id: string, all: (pull: Pull) => (T & { id: string })[]): Found<T> | undefined {
    for (const pull of pulls) {
      const one = all(pull).find((each) => each.id === id);

      if (one !== undefined) {
        readBranches(pull);

        return { pull, found: one };
      }
    }

    return undefined;
  }

  return {
    pull: (id) =>
      known(
        id,
        found(id, (pull) => [pull]),
      ).pull,
    review: (id) => known(id, found(id, view.reviews)),
    thread: (id) => known(id, found(id, view.threads)),
    node: (id) => {
      const pull = found(id, (one) => [one]);
      const review = found(id, view.reviews);
      const thread = found(id, view.threads);

      return known(
        id,
        (pull && view.pull(pull.pull)) ??
          (review && view.review(review.pull, review.found)) ??
          (thread && view.thread(thread.pull, thread.found)),
      );
    },
  };
}

// What the viewer can change. A review started counts as beside another that's pending, rather than
// after it, and so is taken, where that has a number from `beside` on.
export function mutationsOf(
  next: Next,
  { viewer, view, nodes, beside }: { viewer: string; view: View; nodes: Nodes; beside: number },
): Thing {
  function pendingOf(pull: Pull): Review | undefined {
    return pull.reviews.find(
      ({ author, state, number }) => author === viewer && state === "PENDING" && number < beside,
    );
  }

  function resolving(args: Variables, resolvedBy: string | null): Thing {
    const input = inputs.resolveReviewThread.parse(args["input"]);
    const { pull, found: thread } = nodes.thread(input.threadId);
    const mutation = resolvedBy === null ? "UnresolveReviewThread" : "ResolveReviewThread";

    if (pull.author !== viewer && pull.permission !== "WRITE") {
      throw new Refusal(
        "FORBIDDEN",
        `${viewer} does not have the correct permissions to execute \`${mutation}\``,
      );
    }

    // Again is harmless, and stays who first did.
    thread.resolvedBy = resolvedBy === null ? null : (thread.resolvedBy ?? resolvedBy);

    return payloadOf(mutation, input, { thread: view.thread(pull, thread) });
  }

  return new Thing(
    "Mutation",
    {},
    {
      addPullRequestReview: (args) => {
        const input = inputs.addPullRequestReview.parse(args["input"]);
        const { threads: drafts } = input;
        const pull = nodes.pull(input.pullRequestId);

        refuseLocked(pull);

        if (pull.isTooSoon && drafts.length > 0) {
          throw new Refusal(
            "UNPROCESSABLE",
            drafts.map(() => "was submitted too quickly").join(", "),
          );
        }

        if (pendingOf(pull) !== undefined) {
          throw new Refusal(
            "UNPROCESSABLE",
            "User can only have one pending review per pull request",
          );
        }

        const { review } = startReview(
          next,
          pull,
          {
            author: viewer,
            state: "PENDING",
            body: input.body ?? "",
            commit: input.commitOID ?? undefined,
            threads: drafts,
            replies: [],
          },
          false,
        );

        pull.isTooSoon = drafts.length >= many;

        return payloadOf(
          "AddPullRequestReview",
          input,
          {},
          {
            pullRequestReview: () => {
              if (pull.isTooSoon) {
                throw new Refusal(
                  "RESOURCE_LIMITS_EXCEEDED",
                  "Resource limits for this query exceeded.",
                );
              }

              return view.review(pull, review);
            },
          },
        );
      },

      addPullRequestReviewThreadReply: (args) => {
        const input = inputs.addPullRequestReviewThreadReply.parse(args["input"]);
        const { pull, found: thread } = nodes.thread(input.pullRequestReviewThreadId);

        refuseLocked(pull);

        const own = input.pullRequestReviewId ?? undefined;
        const joined = own === undefined ? pendingOf(pull) : nodes.review(own).found;

        if (joined !== undefined && joined.state !== "PENDING") {
          throw new Refusal("UNPROCESSABLE", "Review has already been submitted");
        }

        // One of its own is public at once.
        const review =
          joined ??
          startReview(
            next,
            pull,
            {
              author: viewer,
              state: "COMMENTED",
              body: "",
              commit: undefined,
              threads: [],
              replies: [],
            },
            false,
          ).review;

        return payloadOf("AddPullRequestReviewThreadReply", input, {
          comment: view.comment(
            pull,
            thread,
            addComment(next, thread, review, { body: input.body, hidden: null }),
          ),
        });
      },

      submitPullRequestReview: (args) => {
        const input = inputs.submitPullRequestReview.parse(args["input"]);
        const { pull, found: review } = nodes.review(input.pullRequestReviewId);

        submitReview(next, pull, review, input);

        return payloadOf("SubmitPullRequestReview", input, {
          pullRequestReview: view.review(pull, review),
        });
      },

      deletePullRequestReview: (args) => {
        const input = inputs.deletePullRequestReview.parse(args["input"]);
        const { pull, found: review } = nodes.review(input.pullRequestReviewId);

        deleteReview(pull, review);

        return payloadOf("DeletePullRequestReview", input, {
          pullRequestReview: view.review(pull, review),
        });
      },

      resolveReviewThread: (args) => resolving(args, viewer),
      unresolveReviewThread: (args) => resolving(args, null),
    },
  );
}
