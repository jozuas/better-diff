// What the tests' GitHub knows of GitHub's GraphQL schema: the types and fields Better Diff asks for,
// as GitHub publishes them, so that a document with any other is refused, as nonsense would be.
export const schema = `
type Query {
  viewer: User!
  repository(owner: String!, name: String!): Repository
  node(id: ID!): Node
  rateLimit: RateLimit
}
type Mutation {
  addPullRequestReview(input: AddPullRequestReviewInput!): AddPullRequestReviewPayload
  addPullRequestReviewThreadReply(input: AddPullRequestReviewThreadReplyInput!): AddPullRequestReviewThreadReplyPayload
  submitPullRequestReview(input: SubmitPullRequestReviewInput!): SubmitPullRequestReviewPayload
  deletePullRequestReview(input: DeletePullRequestReviewInput!): DeletePullRequestReviewPayload
  resolveReviewThread(input: ResolveReviewThreadInput!): ResolveReviewThreadPayload
  unresolveReviewThread(input: UnresolveReviewThreadInput!): UnresolveReviewThreadPayload
}
type AddPullRequestReviewPayload {
  clientMutationId: String
  pullRequestReview: PullRequestReview
}
type AddPullRequestReviewThreadReplyPayload {
  clientMutationId: String
  comment: PullRequestReviewComment
}
type SubmitPullRequestReviewPayload {
  clientMutationId: String
  pullRequestReview: PullRequestReview
}
type DeletePullRequestReviewPayload {
  clientMutationId: String
  pullRequestReview: PullRequestReview
}
type ResolveReviewThreadPayload {
  clientMutationId: String
  thread: PullRequestReviewThread
}
type UnresolveReviewThreadPayload {
  clientMutationId: String
  thread: PullRequestReviewThread
}
type Node {
  id: ID!
}
type Actor {
  login: String!
  avatarUrl(size: Int): URI!
}
type User {
  id: ID!
  login: String!
  avatarUrl(size: Int): URI!
}
type RateLimit {
  cost: Int!
  limit: Int!
  nodeCount: Int!
  remaining: Int!
  resetAt: DateTime!
}
type PageInfo {
  endCursor: String
  hasNextPage: Boolean!
}
type Commit {
  oid: GitObjectID!
}
type Repository {
  id: ID!
  isArchived: Boolean!
  isLocked: Boolean!
  nameWithOwner: String!
  pullRequest(number: Int!): PullRequest
  viewerPermission: RepositoryPermission
}
type PullRequest {
  activeLockReason: LockReason
  author: Actor
  baseRefName: String!
  baseRefOid: GitObjectID!
  body: String!
  createdAt: DateTime!
  headRef: Ref
  headRefName: String!
  headRefOid: GitObjectID!
  headRepository: Repository
  id: ID!
  isCrossRepository: Boolean!
  isDraft: Boolean!
  locked: Boolean!
  number: Int!
  reviewDecision: PullRequestReviewDecision
  reviewThreads(after: String, first: Int, last: Int): PullRequestReviewThreadConnection!
  reviews(after: String, author: String, first: Int, last: Int, states: [PullRequestReviewState!]): PullRequestReviewConnection
  state: PullRequestState!
  title: String!
  url: URI!
  viewerCanUpdate: Boolean!
  viewerDidAuthor: Boolean!
}
type Ref {
  associatedPullRequests(after: String, first: Int, headRefName: String, last: Int, states: [PullRequestState!]): PullRequestConnection!
  id: ID!
  name: String!
}
type PullRequestConnection {
  nodes: [PullRequest]
  pageInfo: PageInfo!
  totalCount: Int!
}
type PullRequestReviewConnection {
  nodes: [PullRequestReview]
  pageInfo: PageInfo!
  totalCount: Int!
}
type PullRequestReview {
  author: Actor
  body: String!
  comments(after: String, first: Int, last: Int): PullRequestReviewCommentConnection!
  commit: Commit
  createdAt: DateTime!
  id: ID!
  state: PullRequestReviewState!
  submittedAt: DateTime
  url: URI!
  viewerDidAuthor: Boolean!
}
type PullRequestReviewThreadConnection {
  nodes: [PullRequestReviewThread]
  pageInfo: PageInfo!
  totalCount: Int!
}
type PullRequestReviewThread {
  comments(after: String, first: Int, last: Int): PullRequestReviewCommentConnection!
  diffSide: DiffSide!
  id: ID!
  isCollapsed: Boolean!
  isOutdated: Boolean!
  isResolved: Boolean!
  path: String!
  resolvedBy: User
  startDiffSide: DiffSide
  subjectType: PullRequestReviewThreadSubjectType!
  viewerCanReply: Boolean!
  viewerCanResolve: Boolean!
  viewerCanUnresolve: Boolean!
}
type PullRequestReviewCommentConnection {
  nodes: [PullRequestReviewComment]
  pageInfo: PageInfo!
  totalCount: Int!
}
type PullRequestReviewComment {
  author: Actor
  authorAssociation: CommentAuthorAssociation!
  body: String!
  commit: Commit
  createdAt: DateTime!
  diffHunk: String!
  fullDatabaseId: BigInt
  id: ID!
  isMinimized: Boolean!
  lastEditedAt: DateTime
  line: Int
  minimizedReason: String
  originalCommit: Commit
  originalLine: Int
  originalStartLine: Int
  path: String!
  pullRequestReview: PullRequestReview
  replyTo: PullRequestReviewComment
  startLine: Int
  state: PullRequestReviewCommentState!
  url: URI!
  viewerCanDelete: Boolean!
  viewerCanUpdate: Boolean!
  viewerDidAuthor: Boolean!
}
`;
