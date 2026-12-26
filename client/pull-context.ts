import { createContext } from "react";

import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import type { ListedThread } from "./pull-threads";
import type { ThreadOnLines } from "./under-line";
import type { Revealing, Visiting } from "./visiting";

// The pull request of the branch checked out, as the panel reads it from GitHub.
export interface PullRead {
  // Undefined where the branch has none, or until it's been asked for.
  pullRequest: PullRequest | undefined;
  // It and its threads, as last read, though they couldn't be read since: undefined until they are.
  read: ThreadsRead | undefined;
  // Why they couldn't be read the last time they were asked for, if they couldn't.
  failure: GitHubFailure | undefined;
  // Reads them again, as once something's posted, and resolves once they have been, or couldn't be.
  onRefresh: () => Promise<void>;
}

// The pull request, if the branch has one, as it's known from what asking for it last answered, if it
// has, with what reads it again.
export function pullRead(
  pullRequest: PullRequest | undefined,
  known: Pick<PullRead, "read" | "failure"> | undefined,
  onRefresh: PullRead["onRefresh"],
): PullRead {
  return { pullRequest, read: known?.read, failure: known?.failure, onRefresh };
}

// The panel's, around all that it shows, and none outside it.
export const PullReadContext = createContext(pullRead(undefined, undefined, async () => {}));

// The pull request's threads where they are here, and what the view does with them.
export interface PullThreads extends Visiting {
  // In the order the review lists them.
  listed: readonly ListedThread[];
  // On each of the lines they show under.
  onLines: readonly ThreadOnLines[];
  // The IDs of the resolved ones that are unfolded, and what unfolds one, or folds it.
  unfolded: ReadonlySet<string>;
  onFold: (thread: string, folded: boolean) => void;
  // The one to show, if any, and what shows one in the diff that has its line, if one does.
  revealing: Revealing | undefined;
  onShow: (listed: ListedThread) => void;
}

// The panel's, around its diffs and its review: undefined outside it.
export const PullThreadsContext = createContext<PullThreads | undefined>(undefined);
