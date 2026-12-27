import type { RpcOutput } from "@getpaseo/plugin";

import type { Started } from "../server/attempts";
import type { GitHubReviews } from "../server/github-reviews";
import { postings } from "../server/posting";
import { inTurns } from "../server/workspace-metadata";
import type { settlePostingRpc } from "../shared/posting";
import type { ReviewHost } from "./review-host";

export const prefix = "better-diff.posting.";

const pullRequest = { host: "github.com", repository: "ada/app", number: 1 };

export const nothing = { comments: [], replies: [], message: null };

export const said = { kept: "", sent: "" };

export function startedAt(at: number): Started {
  return {
    ...nothing,
    state: "started",
    at,
    isUntold: true,
    pullRequest,
    commit: "a".repeat(40),
    verdict: "COMMENT",
    last: null,
    review: null,
    message: said,
  };
}

// The attempts the workspace keeps, by their IDs, in order.
export function keptOn(host: ReviewHost): string[] {
  return Object.keys(host.metadata("w") ?? {})
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .toSorted();
}

function unasked(): never {
  throw new Error("Nothing else is asked.");
}

// GitHub, as it has no reviews of the viewer's.
const reviews: GitHubReviews = {
  mine: async () => {
    const mine = await Promise.resolve({ kind: "read" as const, reviews: [] });

    return mine;
  },
  read: unasked,
  create: unasked,
  reply: unasked,
  submit: unasked,
  remove: unasked,
};

export type Settled = RpcOutput<typeof settlePostingRpc>;

export const onBranch = { ...pullRequest, branch: "a", base: "b", isGitHub: true };

export function postingsAt(now: number): ReturnType<typeof postings> {
  return postings(inTurns(), {
    reviewsOf: () => reviews,
    placesOf: unasked,
    keepPostedFrom: unasked,
    resolve: unasked,
    now: () => now,
  });
}

// Settles what's left on the host at the time, where GitHub has no reviews of the viewer's, and says what
// came of the attempt.
export async function settled(
  host: ReviewHost,
  now: number,
  attempt: string | null,
): Promise<Settled> {
  const { settle } = postingsAt(now);
  const came = await settle({ workspace: "w", pullRequest: onBranch, attempt }, host);

  return came;
}

// Has the workspace keep that what came of the attempt is told.
export async function tell(host: ReviewHost, attempt: string): Promise<void> {
  await postingsAt(0).told({ workspace: "w", attempt }, host);
}

// What came of an attempt that's to be told, or that there's none.
export function isSettled(
  came: Extract<Settled, { isSettled: true }>["came"],
  attempt = "one",
): Settled {
  return { isSettled: true, came, ...(came && { attempt, pullRequest }) };
}

export const nothingPosted = isSettled({ kind: "nothing" });
