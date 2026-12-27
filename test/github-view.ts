import { z } from "zod";

import { Thing } from "./github-answers";
import { headOf, mayWrite, placeNow, readBranches, Refusal } from "./github-state";
import type { Comment, Pull, Review, Thread } from "./github-state";
import type { Variables } from "./graphql";

const page = z.object({
  first: z.int().nullish(),
  last: z.int().nullish(),
  after: z.string().nullish(),
});

// The number GitHub made what has the ID as, as `PRRT_12`.
function madeAs({ fields }: Thing): number {
  return Number(z.string().parse(fields["id"]).replace(/^\D+/u, ""));
}

// The things a page at a time, as the arguments say, in the order they were made in.
function connectionOf(type: string, name: string, things: Thing[], args: Variables): Thing {
  const { first, last, after } = page.parse(args);
  const count = first ?? last ?? undefined;

  if (count === undefined) {
    throw new Refusal(
      "MISSING_PAGINATION_BOUNDARIES",
      `You must provide a \`first\` or \`last\` value to properly paginate the \`${name}\` connection.`,
    );
  }

  if (count > 100) {
    throw new Refusal(
      "EXCESSIVE_PAGINATION",
      `Requesting ${count} records on the \`${name}\` connection exceeds the \`first\` limit of 100 records.`,
    );
  }

  // From what came next once the last on the page before was made, though that's gone since.
  const start = Number(/^after:(?<at>\d+)$/u.exec(after ?? "after:0")?.groups?.["at"]);

  const left = things
    .filter((thing) => madeAs(thing) > start)
    .toSorted((one, other) => madeAs(one) - madeAs(other));

  const nodes = first === count ? left.slice(0, count) : left.slice(-count);
  const end = nodes.at(-1);

  return new Thing(`${type}Connection`, {
    totalCount: things.length,
    pageInfo: new Thing("PageInfo", {
      hasNextPage: end !== left.at(-1),
      endCursor: end === undefined ? null : `after:${madeAs(end)}`,
    }),
    nodes,
  });
}

function commitOf(oid: string): Thing {
  return new Thing("Commit", { oid });
}

export function userOf(login: string): Thing {
  return new Thing("User", {
    id: `U_${login}`,
    login,
    avatarUrl: `https://avatars.github.localhost/${login}`,
  });
}

// Nobody, once their account's gone.
function accountOf({ goneAccounts }: Pull, login: string): Thing | null {
  return goneAccounts.includes(login) ? null : userOf(login);
}

const chosen = z.object({
  author: z.string().nullish(),
  states: z
    .array(z.enum(["PENDING", "COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED"]))
    .nullish(),
});

const inStates = z.object({ states: z.array(z.enum(["OPEN", "CLOSED", "MERGED"])).nullish() });

// Whether the two are of the same branch, in the same repository.
function areOfOne(one: Pull, other: Pull): boolean {
  const [first, second] = [one, other].map(
    ({ repository, fork, head }) => `${fork?.repository ?? repository} ${head.name}`,
  );

  return first === second;
}

const numbered = z.object({ number: z.int() });

// What someone sees of GitHub.
export interface View {
  // Those that aren't pending, or are their own.
  reviews: (pull: Pull) => Review[];
  threads: (pull: Pull) => Thread[];
  // A repository, by its name, with the pull requests to it.
  repository: (name: string, pulls: readonly Pull[]) => Thing;
  pull: (pull: Pull) => Thing;
  review: (pull: Pull, review: Review) => Thing;
  thread: (pull: Pull, thread: Thread) => Thing;
  comment: (pull: Pull, thread: Thread, comment: Comment) => Thing;
}

export function viewOf(viewer: string, all: readonly Pull[]): View {
  function isSeen({ author, state }: Review): boolean {
    return state !== "PENDING" || author === viewer;
  }

  function commentsIn({ comments }: Thread): Comment[] {
    return comments.filter(({ review }) => isSeen(review));
  }

  const view: View = {
    reviews: (pull) => pull.reviews.filter(isSeen),

    threads: (pull) => pull.threads.filter((thread) => commentsIn(thread).length > 0),

    repository: (name, pulls) =>
      new Thing(
        "Repository",
        {
          id: `R_${name}`,
          nameWithOwner: name,
          isArchived: false,
          isLocked: false,
          viewerPermission: pulls[0]?.permission ?? "READ",
        },
        {
          pullRequest: (args) => {
            const { number } = numbered.parse(args);
            const pull = pulls.find((one) => one.repository === name && one.number === number);

            if (pull === undefined) {
              throw new Refusal(
                "NOT_FOUND",
                `Could not resolve to a PullRequest with the number of ${number}.`,
              );
            }

            readBranches(pull);

            return view.pull(pull);
          },
        },
      ),

    pull: (pull) => {
      const { id, url, number, title, body, state, author, createdAt } = pull;
      const { isDraft, isLocked, base, head } = pull;

      return new Thing(
        "PullRequest",
        {
          id,
          number,
          url,
          title,
          body,
          state,
          isDraft,
          createdAt,
          author: accountOf(pull, author),
          locked: isLocked,
          activeLockReason: null,
          viewerDidAuthor: author === viewer,
          viewerCanUpdate: author === viewer || mayWrite(pull),
          baseRefName: base.name,
          baseRefOid: base.commit,
          headRefName: head.name,
          headRefOid: headOf(pull),
          isCrossRepository: pull.fork !== undefined,
          reviewDecision: null,
        },
        {
          headRef: () =>
            pull.isHeadGone
              ? null
              : new Thing(
                  "Ref",
                  { id: `REF_${id}`, name: head.name },
                  {
                    associatedPullRequests: (args) => {
                      const { states } = inStates.parse(args);

                      return connectionOf(
                        "PullRequest",
                        "associatedPullRequests",
                        all.flatMap((one) =>
                          areOfOne(one, pull) && states?.includes(one.state) !== false
                            ? [view.pull(one)]
                            : [],
                        ),
                        args,
                      );
                    },
                  },
                ),
          headRepository: () => view.repository(pull.fork?.repository ?? pull.repository, [pull]),
          reviews: (args) => {
            const { author: by, states } = chosen.parse(args);

            const reviews = view
              .reviews(pull)
              .filter((one) => (by ?? one.author) === one.author)
              .filter((one) => states?.includes(one.state) !== false);

            return connectionOf(
              "PullRequestReview",
              "reviews",
              reviews.map((review) => view.review(pull, review)),
              args,
            );
          },
          reviewThreads: (args) =>
            connectionOf(
              "PullRequestReviewThread",
              "reviewThreads",
              view.threads(pull).map((thread) => view.thread(pull, thread)),
              args,
            ),
        },
      );
    },

    review: (pull, review) => {
      const { id, number, author, state, body, commit, createdAt, submittedAt } = review;

      return new Thing(
        "PullRequestReview",
        {
          id,
          url: `${pull.url}#pullrequestreview-${number}`,
          author: accountOf(pull, author),
          state,
          body,
          commit: pull.goneCommits.includes(commit) ? null : commitOf(commit),
          createdAt,
          submittedAt,
          viewerDidAuthor: author === viewer,
        },
        {
          comments: (args) =>
            connectionOf(
              "PullRequestReviewComment",
              "comments",
              pull.threads.flatMap((thread) =>
                thread.comments
                  .filter((comment) => comment.review === review)
                  .map((comment) => view.comment(pull, thread, comment)),
              ),
              args,
            ),
        },
      );
    },

    thread: (pull, thread) => {
      const { id, side, startSide, startLine, line, subjectType, hunk, resolvedBy } = thread;
      const isOnLine = subjectType === "LINE";
      const mayResolve = pull.author === viewer || mayWrite(pull);
      const now = placeNow(pull, thread, side, line);

      return new Thing(
        "PullRequestReviewThread",
        {
          id,
          path: now.path,
          subjectType,
          diffSide: side,
          startDiffSide: startLine === undefined ? null : startSide,
          isResolved: resolvedBy !== null,
          resolvedBy: resolvedBy === null ? null : accountOf(pull, resolvedBy),
          // As GitHub calls one on a line its diff doesn't show, though it's there.
          isOutdated: isOnLine && (now.line === undefined || hunk === ""),
          isCollapsed: resolvedBy !== null,
          viewerCanReply: !pull.isLocked || mayWrite(pull),
          viewerCanResolve: mayResolve && resolvedBy === null,
          viewerCanUnresolve: mayResolve && resolvedBy !== null,
        },
        {
          comments: (args) =>
            connectionOf(
              "PullRequestReviewComment",
              "comments",
              commentsIn(thread).map((comment) => view.comment(pull, thread, comment)),
              args,
            ),
        },
      );
    },

    comment: (pull, thread, comment) => {
      const { id, number, review, body, createdAt, hidden } = comment;
      const isOnLine = thread.subjectType === "LINE";
      const { startLine: start, startSide, side, commit, hunk } = thread;
      const now = placeNow(pull, thread, side, thread.line);
      const line = isOnLine ? now.line : undefined;
      const isGone = isOnLine && line === undefined;
      const [first = comment] = thread.comments;

      return new Thing(
        "PullRequestReviewComment",
        {
          id,
          fullDatabaseId: String(number),
          url: `${pull.url}#discussion_r${number}`,
          author: accountOf(pull, review.author),
          authorAssociation: review.author === pull.author ? "OWNER" : "CONTRIBUTOR",
          body,
          createdAt,
          lastEditedAt: null,
          state: review.state === "PENDING" ? "PENDING" : "SUBMITTED",
          path: now.path,
          commit: commitOf(isGone ? commit : headOf(pull)),
          originalCommit: pull.goneCommits.includes(commit) ? null : commitOf(commit),
          line: line ?? null,
          startLine:
            (isGone || start === undefined
              ? undefined
              : placeNow(pull, thread, startSide, start).line) ?? null,
          originalLine: isOnLine ? thread.line : null,
          originalStartLine: start ?? null,
          diffHunk: hunk,
          isMinimized: hidden !== null,
          minimizedReason: hidden === "" ? null : hidden,
          viewerDidAuthor: review.author === viewer,
          viewerCanUpdate: review.author === viewer,
          viewerCanDelete: review.author === viewer,
        },
        {
          replyTo: () => (first === comment ? null : view.comment(pull, thread, first)),
          pullRequestReview: () => view.review(pull, review),
        },
      );
    },
  };

  return view;
}
