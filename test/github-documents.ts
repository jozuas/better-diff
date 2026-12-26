import { z } from "zod";

const review = z.object({
  id: z.string(),
  state: z.string(),
  body: z.string(),
  commit: z.object({ oid: z.string() }),
});

const comment = z.object({
  body: z.string(),
  state: z.string(),
  path: z.string(),
  line: z.int().nullable(),
  startLine: z.int().nullable(),
  originalLine: z.int().nullable(),
  diffHunk: z.string(),
});

const thread = z.object({
  id: z.string(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  subjectType: z.string(),
  diffSide: z.string(),
  startDiffSide: z.string().nullable(),
  comments: z.object({ nodes: z.array(comment) }),
});

export type ReadThread = z.infer<typeof thread>;

// What the tests of the tests' GitHub ask it, and what they read the answers with.
export const documents = {
  read: {
    document: `
      query Read($owner: String!, $name: String!, $number: Int!) {
        repository(owner: $owner, name: $name) {
          pullRequest(number: $number) {
            id headRefOid
            reviews(first: 10) { nodes { id state body commit { oid } } }
            reviewThreads(first: 50) { nodes { ...Thread } }
          }
        }
      }
      fragment Thread on PullRequestReviewThread {
        id isResolved isOutdated subjectType diffSide startDiffSide
        comments(first: 50) {
          nodes { body state path line startLine originalLine diffHunk }
        }
      }`,
    schema: z
      .object({
        repository: z.object({
          pullRequest: z.object({
            id: z.string(),
            headRefOid: z.string(),
            reviews: z.object({ nodes: z.array(review) }),
            reviewThreads: z.object({ nodes: z.array(thread) }),
          }),
        }),
      })
      .transform(({ repository }) => ({
        id: repository.pullRequest.id,
        head: repository.pullRequest.headRefOid,
        reviews: repository.pullRequest.reviews.nodes,
        threads: repository.pullRequest.reviewThreads.nodes,
      })),
  },
  page: {
    document: `
      query Page($owner: String!, $name: String!, $number: Int!, $first: Int!, $after: String) {
        repository(owner: $owner, name: $name) {
          pullRequest(number: $number) {
            reviewThreads(first: $first, after: $after) {
              nodes { id }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }`,
    schema: z
      .object({
        repository: z.object({
          pullRequest: z.object({
            reviewThreads: z.object({
              nodes: z.array(z.object({ id: z.string() })),
              pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
            }),
          }),
        }),
      })
      .transform(({ repository }) => {
        const { nodes, pageInfo } = repository.pullRequest.reviewThreads;

        return { threads: nodes, hasNext: pageInfo.hasNextPage, end: pageInfo.endCursor };
      }),
  },
  start: {
    document: `
      mutation Start($input: AddPullRequestReviewInput!) {
        addPullRequestReview(input: $input) { pullRequestReview { id state body commit { oid } } }
      }`,
    schema: z
      .object({ addPullRequestReview: z.object({ pullRequestReview: review }) })
      .transform(({ addPullRequestReview }) => addPullRequestReview.pullRequestReview),
  },
  reply: {
    document: `
      mutation Reply($input: AddPullRequestReviewThreadReplyInput!) {
        addPullRequestReviewThreadReply(input: $input) {
          comment { state pullRequestReview { id state } }
        }
      }`,
    schema: z
      .object({
        addPullRequestReviewThreadReply: z.object({
          comment: z.object({ state: z.string(), pullRequestReview: z.object({ id: z.string() }) }),
        }),
      })
      .transform(({ addPullRequestReviewThreadReply: { comment: made } }) => ({
        state: made.state,
        review: made.pullRequestReview.id,
      })),
  },
  submit: {
    document: `
      mutation Submit($input: SubmitPullRequestReviewInput!) {
        submitPullRequestReview(input: $input) {
          pullRequestReview { id state body commit { oid } }
        }
      }`,
    schema: z
      .object({ submitPullRequestReview: z.object({ pullRequestReview: review }) })
      .transform(({ submitPullRequestReview }) => submitPullRequestReview.pullRequestReview),
  },
  delete: {
    document: `
      mutation Delete($input: DeletePullRequestReviewInput!) {
        deletePullRequestReview(input: $input) { pullRequestReview { id } }
      }`,
    schema: z.object({ deletePullRequestReview: z.object({}) }),
  },
  resolve: {
    document: `
      mutation Resolve($input: ResolveReviewThreadInput!) {
        resolveReviewThread(input: $input) { thread { isResolved resolvedBy { login } } }
      }`,
    schema: z.object({ resolveReviewThread: z.object({ thread: z.object({}) }) }),
  },
  unresolve: {
    document: `
      mutation Unresolve($input: UnresolveReviewThreadInput!) {
        unresolveReviewThread(input: $input) { thread { isResolved resolvedBy { login } } }
      }`,
    schema: z.object({ unresolveReviewThread: z.object({ thread: z.object({}) }) }),
  },
  node: {
    document: `
      query Node($id: ID!) {
        node(id: $id) { ... on PullRequestReview { id state body commit { oid } } }
      }`,
    schema: z.object({ node: review }).transform(({ node }) => node),
  },
};
