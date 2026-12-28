import type { GitHubReviews, ViewerReview } from "../server/github-reviews";
import { pullPage } from "../shared/pull-request";
import type { PullRequest } from "../shared/pull-request";

// What becomes of what GitHub's asked: it's done, and said to be, or isn't, or isn't known to be, whether or
// not it is.
export type Came = "done" | "refused" | "lost" | "never";

interface PullsOnGitHub {
  // The viewer's reviews of a pull request, with only comments.
  reviewsOf: (pull: Pick<PullRequest, "host" | "repository" | "number">) => GitHubReviews;
}

const failure = { kind: "refused", reason: "Refused" } as const;

const states = {
  COMMENT: "COMMENTED",
  APPROVE: "APPROVED",
  REQUEST_CHANGES: "CHANGES_REQUESTED",
} as const;

// A GitHub with any pull request there's asked for, that does the next thing it's asked once what comes of it
// is known, and says of each comment it publishes which pull request that's on, by its page.
export function pullsOnGitHub(
  comes: () => Promise<Came>,
  onPublished: (comment: string, page: string) => void,
): PullsOnGitHub {
  const pulls = new Map<string, ViewerReview[]>();

  async function changing<Done>(
    change: () => Done,
  ): Promise<Done | { kind: "notDone" | "unsure"; failure: typeof failure }> {
    const came = await comes();
    const answer = came === "done" || came === "lost" ? change() : undefined;

    return came === "done" && answer !== undefined
      ? answer
      : { kind: came === "refused" ? "notDone" : "unsure", failure };
  }

  return {
    reviewsOf: (pull) => {
      const page = pullPage(pull);
      const reviews = pulls.get(page) ?? [];

      pulls.set(page, reviews);

      function read<Answer>(answer: () => Answer) {
        return async () => {
          const came = await comes();

          return came === "done" ? { kind: "read" as const, ...answer() } : failure;
        };
      }

      function at(id: string): number {
        return reviews.findIndex((each) => each.id === id && each.state === "PENDING");
      }

      const refused = { kind: "notDone", failure } as const;

      return {
        mine: read(() => ({ reviews: [...reviews] })),
        read: async (id) => {
          const answer = await read(() => ({
            review: reviews.find((each) => each.id === id) ?? null,
          }))();

          return answer;
        },
        create: async (commit, body, threads) => {
          const answer = await changing(() => {
            if (reviews.some(({ state }) => state === "PENDING")) {
              return refused;
            }

            const id = `${page} ${reviews.length}`;

            const review: ViewerReview = {
              id,
              state: "PENDING",
              url: page,
              body,
              commit,
              comments: threads.map(({ place: { path, line }, body: says }, index) => ({
                id: `${id} ${index}`,
                path,
                line,
                start: null,
                body: says,
                replyTo: null,
              })),
            };

            reviews.push(review);

            return { kind: "done" as const, review };
          });

          return answer;
        },
        reply: async () => {
          await comes();

          return refused;
        },
        submit: async (id, verdict, body) => {
          const answer = await changing(() => {
            const review = reviews[at(id)];

            if (review === undefined) {
              return refused;
            }

            const state = states[verdict];

            reviews.splice(at(id), 1, { ...review, state, body });

            for (const comment of review.comments) {
              onPublished(comment.body, page);
            }

            return { kind: "done" as const, state };
          });

          return answer;
        },
        remove: async (id) => {
          const answer = await changing(() => {
            if (at(id) === -1) {
              return refused;
            }

            reviews.splice(at(id), 1);

            return { kind: "done" as const };
          });

          return answer;
        },
      };
    },
  };
}
