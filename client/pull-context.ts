import { createContext } from "react";

import type { GitHubFailure } from "../shared/github";
import type { PullRequest, Unasked } from "../shared/pull-request";
import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { ReviewComment } from "./comments";
import type { CommentKey } from "./focus-into";
import type { ThreadsKnown } from "./pull-queries";
import type { ListedThread } from "./pull-threads";
import { asAsked } from "./resolving";
import type { AskedOf, Resolving } from "./resolving";
import type { ThreadOnFile, ThreadOnLines } from "./under-line";
import type { Revealing, Visiting } from "./visiting";

// The pull request of the branch checked out, as the panel reads it from GitHub.
export interface PullRead {
  // Undefined where the branch has none, or until it's known.
  pullRequest: PullRequest | undefined;
  // Whether it's known which the branch has, or that it has none.
  isKnown: boolean;
  // The others that the workspace's branches have had, as they were last known.
  before: readonly PullRequest[];
  // It and its threads, as last read, though they couldn't be read since: undefined until they are.
  read: ThreadsRead | undefined;
  // When GitHub was asked for that, in milliseconds since 1970.
  asOf: number | undefined;
  // Why they couldn't be read the last time they were asked for, if they couldn't.
  failure: GitHubFailure | undefined;
  // Reads them again, as once something's posted, and resolves once they have been, or couldn't be.
  onRefresh: () => Promise<void>;
  // Reads them again as what shows them opens, or what they say is asked about, unless they've just been
  // read, and resolves once they have been, or couldn't be, with why.
  onOpened: () => Promise<GitHubFailure | undefined>;
  // Resolves one of its threads, or unresolves it, which shows at once.
  onResolve: Resolving["resolve"];
}

// The pull request, if the branch has one, as it's known from what asking for it last answered, if it
// has, with the threads resolved since as they've been asked to be, and what's given of it.
export function pullRead(
  pullRequest: PullRequest | undefined,
  known: ThreadsKnown | undefined,
  asked: AskedOf,
  given: Pick<PullRead, "isKnown" | "before" | "onRefresh" | "onOpened" | "onResolve">,
): PullRead {
  const read = known?.read;

  return {
    pullRequest,
    read: read === undefined ? undefined : asAsked(read.threads, read.asked, asked),
    asOf: read?.asked,
    failure: known?.failure,
    ...given,
  };
}

// The panel's, around all that it shows, and none outside it.
export const PullReadContext = createContext(
  // Stryker disable next-line ObjectLiteral: what resolves threads shows in the panel, which gives its own.
  pullRead(undefined, undefined, new Map(), {
    // Stryker disable next-line BooleanLiteral: so does what shows the review.
    isKnown: false,
    before: [],
    onRefresh: async () => {},
    onOpened: async () => {},
    // Stryker disable next-line BlockStatement: so does what resolves them.
    onResolve: async () => {
      const none = await Promise.resolve(null);

      return none;
    },
  }),
);

// The panel's: whether what's known of the pull request, or of where its threads are here, may be about to
// change, as while it's read again.
export const PullReadingContext = createContext(false);

// The pull request's threads where they are here, and what the view does with them.
export interface PullThreads extends Visiting {
  // By file, and by line.
  listed: readonly ListedThread[];
  // On each of the lines they show under.
  onLines: readonly ThreadOnLines[];
  // On each of the files whose diffs they show over the lines of.
  onFiles: readonly ThreadOnFile[];
  // The IDs of the resolved ones that are folded, and what folds one, or unfolds it.
  folded: ReadonlySet<string>;
  onFold: (thread: string, isFolded: boolean) => void;
  // What's been unfolded of the long ones, by its ID, a comment or the thread, for those it leaves out, and
  // what unfolds more.
  unfolded: ReadonlySet<string>;
  onUnfold: (ids: readonly string[]) => void;
  // Resolves one, which folds it, or unresolves it.
  onResolve: (thread: PullThread) => void;
  // Moves focus on, from the lines of a comment that had it as it went, to the thread in its place, if
  // it was posted, once that shows.
  onGone: (comment: ReviewComment) => void;
  // The one to show, or the reply pending to one, if any, and what shows one in the diff that has its
  // line, if one does, or a reply to it, by its key, moving focus to it, or leaving that where it is.
  revealing: Revealing | undefined;
  onShow: (listed: ListedThread, reply?: CommentKey) => void;
  onReach: (listed: ListedThread, reply?: CommentKey) => void;
}

// The panel's, around its sidebar, its diffs and its review: undefined outside it.
export const PullThreadsContext = createContext<PullThreads | undefined>(undefined);

// What it takes for the branch's pull request to show, in a panel, while it's unknown for want of `gh`.
export const UnaskedContext = createContext<Unasked | undefined>(undefined);

// What shows the pull request's overview, in a panel.
export const ShowsOverviewContext = createContext<() => void>(() => {});
