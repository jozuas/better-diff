import * as fc from "fast-check";

import type { ReviewComment } from "../client/comments";
import type { PostableReview } from "../client/posting";
import { unpostable } from "../shared/posting";
import type { CommentPlace, PullPlace, Unpostable } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import type { Reply } from "../shared/replies";
import { reviewComments } from "./comments";
import { filePath } from "./file-names";
import { threadsRead } from "./pull-threads";

// The pull request that threadsRead reads.
export const pullRequest: PullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

// A comment on the first line of a.txt, but for what's given.
export function commentOn(given: Partial<ReviewComment> = {}): ReviewComment {
  return { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?", ...given };
}

// Where that comment goes on the pull request.
export const place: PullPlace = { path: "a.txt", side: "RIGHT", line: 1 };

// A reply to that pull request's thread, but for what's given.
export function replyTo(given: Partial<Reply> = {}): Reply {
  return { id: 1, pullRequest: threadsRead().url, thread: "t1", body: "Done", ...given };
}

// A review with nothing in it, but for what's given.
export function postable(given: Partial<PostableReview> = {}): PostableReview {
  return { comments: [], replies: [], message: "", left: [], ...given };
}

// As many comments as asked, each with where it goes.
export function placedComments(count: number): PostableReview["comments"] {
  return Array.from({ length: count }, (_, at) => ({ comment: commentOn({ id: at + 1 }), place }));
}

// Where a comment goes on the pull request, if it can be posted, or why it can't, or nothing of it, as
// of one made since it was asked, which leaves it as one that can't be read, each with what's posted
// of it, and left, for it.
interface CommentAt {
  at: CommentPlace | undefined;
  posted: PullPlace[];
  left: Unpostable[];
}

const commentAt: fc.Arbitrary<CommentAt> = fc.oneof(
  fc
    .record({
      path: filePath,
      side: fc.constantFrom("LEFT" as const, "RIGHT" as const),
      line: fc.integer({ min: 1, max: 4 }),
    })
    .chain((at) =>
      fc.boolean().map((isWhole): CommentAt => ({
        at: { kind: "postable", place: at, isWhole },
        posted: [at],
        left: [],
      })),
    ),
  fc
    .constantFrom(...unpostable.options)
    .map((why): CommentAt => ({ at: { kind: "not", why }, posted: [], left: [why] })),
  fc.constant<CommentAt>({ at: undefined, posted: [], left: ["unread"] }),
);

// Comments pending, each with that.
export const placedPending = reviewComments.chain((comments) =>
  fc
    .tuple(...comments.map(() => commentAt))
    .map((each) => each.map((at, index) => ({ comment: comments[index] ?? commentOn(), ...at }))),
);

// Where the comments go, by their ids, of those it's known of.
export function placesOf(
  pending: readonly { comment: ReviewComment; at: CommentPlace | undefined }[],
): Map<number, CommentPlace> {
  return new Map(
    pending.flatMap(({ comment, at }) => (at === undefined ? [] : [[comment.id, at] as const])),
  );
}
