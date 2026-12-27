import type { Argument, Document, Field, Selection, Variables } from "./graphql";

// What the tests' GitHub knows of GitHub's GraphQL schema: the types and fields Better Diff asks for,
// as GitHub publishes them, so that a document with any other is refused, as nonsense would be.
const schema = `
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

interface FieldType {
  type: string;
  args: Map<string, string>;
}

// Each type's fields, by its name and theirs.
const types = new Map(
  Array.from(schema.matchAll(/^type (?<name>\w+) \{\n(?<fields>.*?)^\}/gmsu), ({ groups }) => [
    groups?.["name"] ?? "",
    new Map<string, FieldType>(
      Array.from(
        (groups?.["fields"] ?? "").matchAll(
          /^ {2}(?<field>\w+)(?:\((?<args>.*)\))?: (?<type>\S+)$/gmu,
        ),
        ({ groups: field }) => [
          field?.["field"] ?? "",
          {
            type: field?.["type"] ?? "",
            args: new Map(
              Array.from(
                (field?.["args"] ?? "").matchAll(/(?<arg>\w+): (?<of>[^,]+)/gu),
                ({ groups: arg }) => [arg?.["arg"] ?? "", arg?.["of"] ?? ""],
              ),
            ),
          },
        ],
      ),
    ),
  ]),
);

// What's wrong with the arguments a field's given.
function wrongArguments(
  { name, args }: Field,
  taken: ReadonlyMap<string, string>,
  { variables }: Document,
): string[] {
  const missing = [...taken].flatMap(([arg, type]) =>
    type.endsWith("!") && !args.some((given) => given.name === arg)
      ? [`Field '${name}' is missing required arguments: ${arg}`]
      : [],
  );

  return [
    ...missing,
    ...args.flatMap(({ name: arg, variable }: Argument) => {
      const type = taken.get(arg);

      if (type === undefined) {
        return [`Field '${name}' doesn't accept argument '${arg}'`];
      }

      if (variable === undefined) {
        return [];
      }

      const declared = variables.get(variable)?.type ?? "nothing";

      return declared === type || declared === `${type}!`
        ? []
        : [`Type mismatch on variable $${variable} and argument ${arg} (${declared} / ${type})`];
    }),
  ];
}

// What's wrong with what's selected of a type, in GitHub's words.
function wrongSelection(
  selected: readonly Selection[],
  type: string,
  document: Document,
): string[] {
  const fields = types.get(type);

  if (fields === undefined) {
    return [`No such type ${type}, so it can't be a fragment condition`];
  }

  return selected.flatMap((selection) => {
    if (selection.kind === "spread") {
      const fragment = document.fragments.get(selection.name);

      return fragment === undefined
        ? [`Fragment ${selection.name} was used, but not defined`]
        : wrongSelection(fragment.selected, fragment.on ?? type, document);
    }

    if (selection.kind === "fragment") {
      return wrongSelection(selection.fragment.selected, selection.fragment.on ?? type, document);
    }

    const { name, selected: inside } = selection.field;

    if (name === "__typename") {
      return [];
    }

    const field = fields.get(name);

    if (field === undefined) {
      return [`Field '${name}' doesn't exist on type '${type}'`];
    }

    const of = field.type.replaceAll(/[[\]!]/gu, "");
    const wrong = wrongArguments(selection.field, field.args, document);

    if (types.has(of)) {
      return inside === undefined
        ? [...wrong, `Field '${name}' returns ${of} but has no selections`]
        : [...wrong, ...wrongSelection(inside, of, document)];
    }

    return inside === undefined ? wrong : [...wrong, `Selections can't be made on ${of}`];
  });
}

// The variables and fragments used in what's selected, and in the fragments it names.
function usedIn(selected: readonly Selection[]): string[] {
  return selected.flatMap((selection) => {
    if (selection.kind === "spread") {
      return [selection.name];
    }

    if (selection.kind === "fragment") {
      return usedIn(selection.fragment.selected);
    }

    const { args, selected: inside = [] } = selection.field;

    return [...args.flatMap(({ uses }) => uses.map((name) => `$${name}`)), ...usedIn(inside)];
  });
}

// What GitHub would refuse the document for before it does any of it, in its words. A variable the
// document doesn't declare is wrong too, though GitHub ignores it.
export function wrongWith(document: Document, given: Variables): string[] {
  const { operation, variables, selected, fragments } = document;

  const used = new Set([
    ...usedIn(selected),
    ...[...fragments.values()].flatMap((fragment) => usedIn(fragment.selected)),
  ]);

  return [
    ...wrongSelection(selected, operation === "mutation" ? "Mutation" : "Query", document),
    ...[...variables.keys()].flatMap((name) =>
      used.has(`$${name}`) ? [] : [`Variable $${name} is declared but not used`],
    ),
    ...[...variables].flatMap(([name, { type, usual }]) =>
      type.endsWith("!") && (given[name] ?? usual ?? null) === null
        ? [`Variable $${name} of type ${type} was provided invalid value`]
        : [],
    ),
    ...Object.keys(given).flatMap((name) =>
      variables.has(name) ? [] : [`Variable $${name} isn't declared`],
    ),
    ...[...fragments.keys()].flatMap((name) =>
      used.has(name) ? [] : [`Fragment ${name} was defined, but not used`],
    ),
  ];
}
