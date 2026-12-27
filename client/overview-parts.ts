import type { PullRequest } from "../shared/pull-request";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import { overDiffsPath } from "./place";
import type { ShownFile } from "./place";
import type { PullRead } from "./pull-context";

// What's known of the branch's pull request as it shows over the diffs of what the branch adds: which it
// is, until it's read, and then what it says, over a file or files opened on their own, on a line.
// Nothing where the branch has none on GitHub, or it can't be read, or until it is, on a line.
export type OverDiffs =
  | { kind: "nothing" }
  | { kind: "reading"; pullRequest: PullRequest }
  | { kind: "line" | "all"; pullRequest: PullRequest; read: ThreadsRead };

export function overDiffsOf(
  { pullRequest, read, failure }: Pick<PullRead, "pullRequest" | "read" | "failure">,
  isSingle: boolean,
): OverDiffs {
  if (pullRequest !== undefined && read !== undefined) {
    return { kind: isSingle ? "line" : "all", pullRequest, read };
  }

  return pullRequest === undefined || isSingle || failure !== undefined
    ? { kind: "nothing" }
    : { kind: "reading", pullRequest };
}

// The ID of the element of the overview's part at the index.
export function partId(overview: string, part: number): string {
  return `${overview}-${part}`;
}

// The ID of what the link of the part with the ID is in.
export function linkIn(part: string): string {
  return `${part}-link`;
}

// What the overview shows, as a view keeps the places of a file's lines, though reviews come before the
// one at the view's top: the pull request, and then each review's message.
export function shownPartsOf(overview: string, messages: readonly PullReview[]): ShownFile {
  const lines = ["", ...messages.map(({ id }) => id)];

  return {
    path: overDiffsPath,
    lines,
    ids: lines.map((_, part) => partId(overview, part)),
  };
}
