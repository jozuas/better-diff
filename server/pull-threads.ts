import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { z } from "zod";

import type { PullSide } from "../shared/github";
import { ownReview } from "../shared/own-review";
import { pullKey } from "../shared/pull-request";
import type { PullRequest } from "../shared/pull-request";
import type {
  LastRead,
  lastReadRpc,
  pullThreadsRpc,
  PullThread,
  ThreadComment,
  ThreadPosition,
} from "../shared/pull-threads";
import { allFrom, dataOf, pullVariables, readOrFailure } from "./github";
import type { Page } from "./github";
import { attemptOf } from "./review-marker";
import { questions } from "./thread-questions";
import type { CommentRead, LaterPage, ThreadRead } from "./thread-questions";
import { untilUnchanged } from "./tries";

type ReadThreads = (
  input: RpcInput<typeof pullThreadsRpc>,
) => Promise<RpcOutput<typeof pullThreadsRpc>>;

interface ReadsKept {
  readThreads: ReadThreads;
  // Whether the pull request is the viewer's, as it was last read in any worktree, if it has been.
  isOwn: (pullRequest: PullRequest) => boolean | undefined;
  lastRead: (input: RpcInput<typeof lastReadRpc>) => RpcOutput<typeof lastReadRpc>;
}

function keyOf({ directory, pullRequest }: RpcInput<typeof pullThreadsRpc>): string {
  const { host, repository, number } = pullRequest;

  return JSON.stringify([directory, host, repository, number]);
}

// The same as what's given to read pull requests, with each as it was last read.
export function readsKept(read: ReadThreads): ReadsKept {
  const kept = new Map<string, LastRead>();
  const own = new Map<string, boolean>();

  return {
    readThreads: async (input) => {
      const asked = Date.now();
      const answer = await read(input);

      if (answer.kind === "read") {
        kept.set(keyOf(input), { threads: answer, asked });
        own.set(pullKey(input.pullRequest), answer.isOwn);
      }

      return answer;
    },
    isOwn: (pullRequest) => own.get(pullKey(pullRequest)),
    lastRead: (input) => ({ last: kept.get(keyOf(input)) ?? null }),
  };
}

// Fetches those of the commits that the repository hasn't, and answers why some couldn't be: null
// where they're all here.
type FetchCommits = (
  directory: string,
  pullRequest: PullRequest,
  commits: readonly string[],
) => Promise<string | null>;

type Start = ThreadRead["start"][number];

type Lines = NonNullable<ThreadPosition["now"]>;

// The lines a comment's on: none where it has no last one, and no start where that's its only one.
function linesOf(line: number | null, startLine: number | null, startSide: PullSide): Lines | null {
  return line === null
    ? null
    : { line, start: startLine === null ? null : { line: startLine, side: startSide } };
}

function positionOf(
  { path, subjectType, diffSide: side, startDiffSide }: ThreadRead,
  { originalCommit, line, startLine, originalLine, originalStartLine, diffHunk }: Start,
): ThreadPosition {
  if (subjectType === "FILE") {
    return { path, isFile: true, side, now: null, made: null, text: null };
  }

  // Null on one line, which has no start.
  const startSide = startDiffSide ?? side;
  const made = linesOf(originalLine, originalStartLine, startSide);

  return {
    path,
    isFile: false,
    side,
    now: linesOf(line, startLine, startSide),
    made: made && originalCommit && { ...made, commit: originalCommit.oid },
    // After its mark, as `+`. A comment on a line the diff doesn't show has no hunk.
    text: diffHunk === "" ? null : diffHunk.slice(diffHunk.lastIndexOf("\n") + 2),
  };
}

function shown({
  id,
  author,
  body,
  createdAt,
  url,
  isMinimized,
  minimizedReason,
}: CommentRead): ThreadComment {
  return {
    id,
    author,
    body,
    written: Date.parse(createdAt),
    url,
    hidden: isMinimized
      ? (minimizedReason ?? "minimized").toLowerCase().replaceAll("_", "-")
      : null,
  };
}

// The thread as everyone sees it, or none where nobody but the viewer does yet.
function threadOf(read: ThreadRead, all: readonly CommentRead[]): PullThread[] {
  const { id, isOutdated, isResolved, resolvedBy, viewerCanReply: canReply } = read;
  const comments = all.flatMap((comment) => (comment.state === "PENDING" ? [] : [shown(comment)]));

  if (comments.length === 0) {
    return [];
  }

  return read.start.map((start) => ({
    id,
    position: positionOf(read, start),
    hunk: start.diffHunk,
    isOutdated,
    isResolved,
    resolvedBy,
    comments,
    canReply,
    canResolve: isResolved ? read.viewerCanUnresolve : read.viewerCanResolve,
  }));
}

// What reads a pull request, with its reviews and its review threads, all of them, and has the commits
// the threads are on fetched. A thread comes in one answer, but for its later comments, so it's the
// lines of threads in different answers that could be of different commits, where the pull request's
// branch or its base moves in between: then it's all read again, a few times at most. GitHub's asked
// for as many threads at once as given, as many comments of each, and as many reviews.
export function pullThreadsRead(fetchCommits: FetchCommits, page = 50): ReadThreads {
  async function readAll(pullRequest: PullRequest) {
    const { host } = pullRequest;
    const variables = { ...pullVariables(pullRequest), page };
    const { threads, reviews, ...pull } = await dataOf({ host, ...questions.threads, variables });
    const commits = new Set([`${pull.head} ${pull.base}`]);

    // The page, and those after it, but for what's after one read once a branch has moved.
    async function allAfter<T>(
      first: Page<T>,
      later: { document: string; schema: z.ZodType<LaterPage<T>> },
    ): Promise<T[]> {
      const all = await allFrom(first, async (after) => {
        const read = await dataOf({ host, ...later, variables: { ...variables, after } });

        commits.add(`${read.head} ${read.base}`);

        return commits.size > 1 ? { ...read, next: null } : read;
      });

      return all;
    }

    const [allThreads, allReviews] = await Promise.all([
      allAfter(threads, questions.laterThreads),
      allAfter(reviews, questions.laterReviews),
    ]);

    return { ...pull, threads: allThreads, reviews: allReviews, changed: commits.size > 1 };
  }

  async function commentsOf(host: string, { id, comments }: ThreadRead): Promise<CommentRead[]> {
    const all = await allFrom(comments, async (after) => {
      const next = await dataOf({
        host,
        ...questions.comments,
        variables: { thread: id, page, after },
      });

      return next;
    });

    return all;
  }

  return async ({ directory, pullRequest }) => {
    const answer = await readOrFailure(async () => {
      const { threads, reviews, pending, changed, ...pull } = await untilUnchanged(async () => {
        const once = await readAll(pullRequest);

        return once;
      });

      if (changed) {
        return {
          kind: "unanswered" as const,
          reason: "The pull request's branches kept moving as its threads were read.",
        };
      }

      const whole = await Promise.all(
        threads.map(async (one) => threadOf(one, await commentsOf(pullRequest.host, one))),
      );

      return {
        kind: "read" as const,
        ...pull,
        pending: pending.find(({ body }) => attemptOf(body) === undefined)?.url ?? null,
        threads: whole.flat(),
        // One can be submitted long after it's started, and GitHub doesn't say which it orders them by.
        reviews: reviews.toSorted((one, other) => one.submitted - other.submitted),
      };
    });

    if (answer.kind !== "read") {
      return answer;
    }

    // Those outdated threads were made on, as they've no line in the pull request's own any more.
    const made = answer.threads.flatMap(({ isOutdated, position }) =>
      isOutdated && position.made ? [position.made.commit] : [],
    );

    const commits = new Set([answer.head, answer.base, ...made]);
    const unfetched = await fetchCommits(directory, pullRequest, [...commits]);
    const reviewed = ownReview(answer);

    // Where it can't be, only what's changed since that review isn't here.
    if (reviewed !== undefined) {
      await fetchCommits(directory, pullRequest, [reviewed.commit]);
    }

    return { ...answer, unfetched };
  };
}
