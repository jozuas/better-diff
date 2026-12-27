import { z } from "zod";

import { pullSide } from "../shared/github";
import type { PullReview } from "../shared/pull-threads";
import { pageInfo, pageOf } from "./github";
import type { Page } from "./github";
import { openFromHead, othersOpen, pullState } from "./open-from";

const account = z
  .object({ login: z.string() })
  .nullable()
  .transform((one) => one?.login ?? null);

const comment = z.object({
  id: z.string(),
  // None where the account's gone.
  author: account,
  body: z.string(),
  createdAt: z.string(),
  url: z.string(),
  // `PENDING` in a review the viewer hasn't submitted.
  state: z.string(),
  isMinimized: z.boolean(),
  // As `OFF_TOPIC`, though GitHub documents `off-topic`.
  minimizedReason: z.string().nullable(),
});

export type CommentRead = z.output<typeof comment>;

const comments = pageOf(comment);

// Where a comment that starts a thread is: GitHub's own page goes by the lines it gives for this, and
// not by those it gives for the thread, which can be others.
const start = z.object({
  // None once GitHub no longer has it.
  originalCommit: z.object({ oid: z.string() }).nullable(),
  // The last line, and on several, the first, as they're numbered now, and as they were made.
  line: z.int().nullable(),
  startLine: z.int().nullable(),
  originalLine: z.int().nullable(),
  originalStartLine: z.int().nullable(),
  diffHunk: z.string(),
});

const thread = z.object({
  id: z.string(),
  path: z.string(),
  subjectType: z.string(),
  diffSide: pullSide,
  // The side of the first of several lines: none where it's on one.
  startDiffSide: pullSide.nullable(),
  isOutdated: z.boolean(),
  isResolved: z.boolean(),
  resolvedBy: account,
  viewerCanReply: z.boolean(),
  viewerCanResolve: z.boolean(),
  viewerCanUnresolve: z.boolean(),
  // Its first comment.
  start: z.object({ nodes: z.array(start) }).transform(({ nodes }) => nodes),
  comments,
});

// A thread with the first page of its comments.
export type ThreadRead = z.output<typeof thread>;

const submittedState = z.enum(["COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED"]);

const verdicts = {
  COMMENTED: "commented",
  APPROVED: "approved",
  CHANGES_REQUESTED: "changesRequested",
  DISMISSED: "dismissed",
} as const;

const review = z
  .object({
    id: z.string(),
    author: account,
    state: submittedState,
    body: z.string(),
    // Only one that's pending has none.
    submittedAt: z.string(),
    url: z.string(),
    // None once GitHub no longer has it.
    commit: z.object({ oid: z.string() }).nullable(),
  })
  .transform(({ state, submittedAt, commit, ...given }): PullReview => ({
    ...given,
    verdict: verdicts[state],
    submitted: Date.parse(submittedAt),
    commit: commit?.oid ?? null,
  }));

const commentsFragment = `
fragment Comments on PullRequestReviewCommentConnection {
  nodes { id author { login } body createdAt url state isMinimized minimizedReason }
  ${pageInfo}
}`;

const threadsFragment = `
fragment Threads on PullRequestReviewThreadConnection {
  nodes {
    id path subjectType diffSide startDiffSide
    isOutdated isResolved resolvedBy { login }
    viewerCanReply viewerCanResolve viewerCanUnresolve
    start: comments(first: 1) {
      nodes {
        originalCommit { oid } line startLine originalLine originalStartLine diffHunk
      }
    }
    comments(first: $page) { ...Comments }
  }
  ${pageInfo}
}
${commentsFragment}`;

const reviewsFragment = `
fragment Reviews on PullRequestReviewConnection {
  nodes { id author { login } state body submittedAt url commit { oid } }
  ${pageInfo}
}`;

const submitted = `states: [${submittedState.options.join(", ")}]`;

// A page after the first of what a pull request has many of, with where its branches are by then.
export interface LaterPage<T> extends Page<T> {
  head: string;
  base: string;
}

function laterPage<T>(node: z.ZodType<T>): z.ZodType<LaterPage<T>> {
  return z
    .object({
      repository: z.object({
        pullRequest: z.object({
          headRefOid: z.string(),
          baseRefOid: z.string(),
          later: pageOf(node),
        }),
      }),
    })
    .transform(({ repository: { pullRequest } }) => ({
      ...pullRequest.later,
      head: pullRequest.headRefOid,
      base: pullRequest.baseRefOid,
    }));
}

// What GitHub calls what lets someone write to a repository.
const writing: ReadonlySet<string | null> = new Set(["WRITE", "MAINTAIN", "ADMIN"]);

// What GitHub's asked of a pull request, its threads and its reviews, and to do with the threads, each
// with what its answer is read with.
export const questions = {
  threads: {
    document: `
query PullRequestThreads($owner: String!, $name: String!, $number: Int!, $page: Int!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    viewerPermission
    pullRequest(number: $number) {
      url
      title
      author { login }
      state
      isDraft
      locked
      body
      createdAt
      headRefOid
      baseRefOid
      baseRefName
      viewerDidAuthor
      ${openFromHead.selected}
      pending: reviews(first: 50, states: [PENDING]) { nodes { url body } }
      reviews(first: $page, ${submitted}) { ...Reviews }
      reviewThreads(first: $page) { ...Threads }
    }
  }
}
${reviewsFragment}
${threadsFragment}`,
    schema: z
      .object({
        viewer: z.object({ login: z.string() }),
        repository: z.object({
          // None for one who has no access to it but as anyone does.
          viewerPermission: z.string().nullable(),
          pullRequest: z.object({
            url: z.string(),
            title: z.string(),
            author: account,
            state: pullState,
            isDraft: z.boolean(),
            locked: z.boolean(),
            body: z.string(),
            createdAt: z.string(),
            headRefOid: z.string(),
            baseRefOid: z.string(),
            baseRefName: z.string(),
            viewerDidAuthor: z.boolean(),
            headRef: openFromHead.schema,
            pending: z.object({
              nodes: z.array(z.object({ url: z.string(), body: z.string() })),
            }),
            reviews: pageOf(review),
            reviewThreads: pageOf(thread),
          }),
        }),
      })
      .transform(({ viewer, repository: { viewerPermission, pullRequest } }) => ({
        viewer: viewer.login,
        url: pullRequest.url,
        title: pullRequest.title,
        author: pullRequest.author,
        state: pullRequest.state,
        isDraft: pullRequest.isDraft,
        isLocked: pullRequest.locked,
        canWrite: writing.has(viewerPermission),
        body: pullRequest.body,
        opened: Date.parse(pullRequest.createdAt),
        head: pullRequest.headRefOid,
        base: pullRequest.baseRefOid,
        into: pullRequest.baseRefName,
        isOwn: pullRequest.viewerDidAuthor,
        alsoOpen: othersOpen(pullRequest.url, pullRequest.headRef),
        pending: pullRequest.pending.nodes,
        reviews: pullRequest.reviews,
        threads: pullRequest.reviewThreads,
      })),
  },
  laterThreads: {
    document: `
query LaterThreads(
  $owner: String!, $name: String!, $number: Int!, $page: Int!, $after: String!
) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      headRefOid
      baseRefOid
      later: reviewThreads(first: $page, after: $after) { ...Threads }
    }
  }
}
${threadsFragment}`,
    schema: laterPage(thread),
  },
  laterReviews: {
    document: `
query LaterReviews(
  $owner: String!, $name: String!, $number: Int!, $page: Int!, $after: String!
) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      headRefOid
      baseRefOid
      later: reviews(first: $page, after: $after, ${submitted}) { ...Reviews }
    }
  }
}
${reviewsFragment}`,
    schema: laterPage(review),
  },
  comments: {
    document: `
query ThreadComments($thread: ID!, $page: Int!, $after: String!) {
  node(id: $thread) {
    ... on PullRequestReviewThread {
      comments(first: $page, after: $after) { ...Comments }
    }
  }
}
${commentsFragment}`,
    schema: z.object({ node: z.object({ comments }) }).transform(({ node }) => node.comments),
  },
  resolve: {
    document: `
mutation ResolveThread($input: ResolveReviewThreadInput!) {
  resolveReviewThread(input: $input) { thread { id } }
}`,
    schema: z.object({ resolveReviewThread: z.object({}) }),
  },
  unresolve: {
    document: `
mutation UnresolveThread($input: UnresolveReviewThreadInput!) {
  unresolveReviewThread(input: $input) { thread { id } }
}`,
    schema: z.object({ unresolveReviewThread: z.object({}) }),
  },
  written: {
    document: `
query WrittenIn($thread: ID!, $page: Int!) {
  viewer { login }
  node(id: $thread) {
    ... on PullRequestReviewThread {
      isResolved
      comments(last: $page) { nodes { id author { login } isMinimized } }
    }
  }
}`,
    schema: z
      .object({
        viewer: z.object({ login: z.string() }),
        node: z.object({
          isResolved: z.boolean(),
          comments: z.object({
            nodes: z.array(z.object({ id: z.string(), author: account, isMinimized: z.boolean() })),
          }),
        }),
      })
      .transform(({ viewer, node: { isResolved, comments: last } }) => ({
        viewer: viewer.login,
        isResolved,
        // Its last ones, but for those hidden.
        comments: last.nodes
          .filter(({ isMinimized }) => !isMinimized)
          .map(({ id, author }) => ({ id, author, hidden: null })),
      })),
  },
  isResolved: {
    document: `
query IsResolved($thread: ID!) {
  node(id: $thread) { ... on PullRequestReviewThread { isResolved } }
}`,
    schema: z
      .object({ node: z.object({ isResolved: z.boolean() }) })
      .transform(({ node }) => node.isResolved),
  },
};
