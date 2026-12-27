import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import type { SettledNow } from "./posting-queries";
import type { ReviewNotice } from "./posting-told";
import { failureSaid } from "./pull-said";

// What the review says while it's being found out whether what was posted to the pull request got there,
// which GitHub is asked again by itself, or why it can't be, where that's so, and what to do about it.
export function checkingSaid(
  pullRequest: Pick<PullRequest, "number" | "host">,
  unchecked: GitHubFailure | undefined,
): ReviewNotice {
  if (unchecked === undefined) {
    return {
      severity: "waiting",
      said: "GitHub didn't answer. Checking whether your review got there: this can take two minutes.",
    };
  }

  const { said, advice, command, reason } = failureSaid(pullRequest, unchecked);
  const does = command === undefined ? advice : `${advice} \`${command}\``;

  return {
    severity: "warning",
    said: `Can't check whether your review got there. ${said}. ${does}`,
    ...(reason !== undefined && { reason }),
    ...(unchecked.kind === "unauthorized" && { url: unchecked.url }),
  };
}

// What the review says while it's being posted, as the bar does, though the branch checked out since has
// no pull request.
export function postingSaid(pullRequest: Pick<PullRequest, "number"> | undefined): string {
  return `Posting${pullRequest === undefined ? "" : ` to #${pullRequest.number}`}\u2026`;
}

// What the bar says, though the review's closed: that it's being posted, or being found out whether it
// was, or that it can't be.
export function progressSaid(
  pullRequest: Pick<PullRequest, "number"> | undefined,
  { isPosting, settled, unchecked }: SettledNow & { isPosting: boolean },
): string | undefined {
  if (pullRequest === undefined) {
    return undefined;
  }

  if (isPosting) {
    return postingSaid(pullRequest);
  }

  if (settled !== "checking") {
    return undefined;
  }

  return unchecked === undefined
    ? `Checking whether your review got to #${pullRequest.number}\u2026`
    : `Can't check whether your review got to #${pullRequest.number}`;
}
