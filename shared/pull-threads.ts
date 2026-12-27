import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

import { hash } from "./comparison";
import { hideWhitespace } from "./diff";
import { gitHubFailure, pullSide } from "./github";
import { pullRequest } from "./pull-request";
import { commentTarget, mergeBase } from "./review";

const lineNumber = z.int().positive();

// The lines a thread's on: the last, and where it's on several, the first, and its side.
const threadLines = z.object({
  line: lineNumber,
  start: z.object({ line: lineNumber, side: pullSide }).nullable(),
});

// Where GitHub has a thread, which only the server reads, to find its line here.
const position = z.object({
  // The path the pull request has the file at now, though the thread was made at another.
  path: z.string(),
  // Whether it's on the file as a whole, and so on none of its lines.
  isFile: z.boolean(),
  side: pullSide,
  // Its lines in the pull request's commit, or on the left, in its merge base: none once they're gone.
  now: threadLines.nullable(),
  // Its lines in the commit it was made on, or on the left, in the merge base of that and the base:
  // none where GitHub no longer has the commit.
  made: threadLines.extend({ commit: hash }).nullable(),
  // The text of its last line, where GitHub gives the lines it was made on.
  text: z.string().nullable(),
});

export type ThreadPosition = z.infer<typeof position>;

const threadComment = z.object({
  id: z.string(),
  // None for an account that's gone.
  author: z.string().nullable(),
  // As Markdown.
  body: z.string(),
  // When it was written, in milliseconds since 1970.
  written: z.int(),
  url: z.string(),
  // Why GitHub hides it, as `spam`: none where it doesn't.
  hidden: z.string().nullable(),
});

export type ThreadComment = z.infer<typeof threadComment>;

// Who else has written in a thread since it had just the comments seen, by GitHub's IDs, the last of
// them, or null for an account that's gone: undefined where nobody has, but in a comment it hides.
export function writtenSince(
  seen: readonly string[],
  comments: readonly Pick<ThreadComment, "id" | "author" | "hidden">[],
  viewer: string,
): string | null | undefined {
  return comments.findLast(
    ({ id, author, hidden }) => hidden === null && author !== viewer && !seen.includes(id),
  )?.author;
}

const thread = z.object({
  // GitHub's.
  id: z.string(),
  position,
  // The lines GitHub shows with it, as a hunk of a diff, up to the one it's on: empty where it has none.
  hunk: z.string(),
  isOutdated: z.boolean(),
  isResolved: z.boolean(),
  resolvedBy: z.string().nullable(),
  // From the first, without those the viewer has pending on GitHub.
  comments: z.array(threadComment).min(1),
  // Whether GitHub lets the viewer reply, and resolve it, or unresolve it where it's resolved.
  canReply: z.boolean(),
  canResolve: z.boolean(),
});

export type PullThread = z.infer<typeof thread>;

const review = z.object({
  // GitHub's.
  id: z.string(),
  // None for an account that's gone.
  author: z.string().nullable(),
  // One that approved, or requested changes, is dismissed once someone has taken that back on GitHub.
  verdict: z.enum(["commented", "approved", "changesRequested", "dismissed"]),
  // As Markdown: empty where it's only comments, as the review GitHub makes of a lone reply is.
  body: z.string(),
  // When it was submitted, in milliseconds since 1970.
  submitted: z.int(),
  url: z.string(),
  // The commit it's of: none once GitHub no longer has it.
  commit: hash.nullable(),
});

export type PullReview = z.infer<typeof review>;

const threadsRead = z.object({
  kind: z.literal("read"),
  // Who `gh` is signed in as, who a review is posted as.
  viewer: z.string(),
  url: z.string(),
  title: z.string(),
  // Who opened it: none for an account that's gone.
  author: z.string().nullable(),
  state: z.enum(["open", "merged", "closed"]),
  isDraft: z.boolean(),
  // Whether its conversation is, so that GitHub takes a review of it only from those who can write to its
  // repository, and whether the viewer can.
  isLocked: z.boolean(),
  canWrite: z.boolean(),
  // Its description, as Markdown: empty where it has none.
  body: z.string(),
  // When it was opened, in milliseconds since 1970.
  opened: z.int(),
  // The commits the pull request's branch is at, and its base was at, as GitHub has them, and which branch
  // that is.
  head: hash,
  base: hash,
  into: z.string(),
  // Whether the viewer opened it, and so can only comment on it.
  isOwn: z.boolean(),
  // The others open from its branch into its repository, each with what it's into, and its page.
  alsoOpen: z.array(z.object({ number: z.int(), base: z.string(), url: z.string() })),
  // The page of a review the viewer has pending on GitHub, which Better Diff didn't make.
  pending: z.string().nullable(),
  // Why those of the commits that aren't here couldn't be fetched: none where they all are here.
  unfetched: z.string().nullable(),
  threads: z.array(thread),
  // Every review submitted, from the first, those of no more than comments too.
  reviews: z.array(review),
});

export type ThreadsRead = z.infer<typeof threadsRead>;

// Whether GitHub takes nothing the viewer writes on the pull request, as its conversation is locked, so far
// as it's been read.
export function isLockedOut(read: Pick<ThreadsRead, "isLocked" | "canWrite"> | undefined): boolean {
  return read?.isLocked === true && !read.canWrite;
}

// Reads the pull request's review threads from GitHub, and fetches the commits they're on that the
// repository hasn't.
export const pullThreadsRpc = defineRpc({
  name: "pull-request.threads",
  input: z.object({ directory: z.string(), pullRequest }),
  output: z.discriminatedUnion("kind", [threadsRead, ...gitHubFailure.options]),
});

const lastRead = z.object({
  threads: threadsRead,
  // When it was asked for, in milliseconds since 1970.
  asked: z.int(),
});

export type LastRead = z.infer<typeof lastRead>;

// The pull request as the worktree's was last read, by any client, where it has been since the plugin's
// server started: what a client that hasn't read it shows while it can't be.
export const lastReadRpc = defineRpc({
  name: "pull-request.last-read",
  input: z.object({ directory: z.string(), pullRequest }),
  output: z.object({ last: lastRead.nullable() }),
});

// How the lines a thread's on differ here from as it was made on them, or as the pull request has them.
const threadChange = z.object({
  // Whether other lines have their place now, or none do.
  how: z.enum(["changed", "removed"]),
  // What changed them, where that's known: uncommitted changes, commits here that the pull request
  // hasn't, or commits it has that aren't here.
  by: z.enum(["uncommitted", "unpushed", "unpulled"]).nullable(),
  // Where it shows in a diff without its last line, in the worktree, and in HEAD, where that hasn't the
  // line either: on the last of the lines that have its place now, or where none do, the line before
  // it, or at the start of the file, its first.
  instead: z.array(commentTarget),
  // The lines it was on, the last few of them, and whether the worktree still has each.
  was: z.array(z.object({ text: z.string(), isKept: z.boolean() })),
});

export type ThreadChange = z.infer<typeof threadChange>;

// What of a thread's file is only here: changes that aren't committed, or commits that aren't pushed.
const fileChanged = z.enum(["uncommitted", "unpushed"]);

export type FileChanged = z.infer<typeof fileChanged>;

const threadPlace = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("lines"),
    // Its last line in each of the review's versions that has it, as a comment on that is kept: none
    // where its change says where it shows instead.
    on: z.array(commentTarget),
    // Once any of its lines aren't in the worktree as they were.
    change: threadChange.exactOptional(),
    // Where it comes among the worktree's lines, by their numbers, where that hasn't its last line:
    // between the two either side of that.
    order: z.number().exactOptional(),
    // How its file has changed since it was as asked, where its lines haven't, and it's only here.
    file: fileChanged.exactOptional(),
  }),
  // On no line here, and why, with the path the file has here: none where it isn't here.
  z.object({
    kind: z.literal("nowhere"),
    why: z.enum(["file", "gone", "noFile", "missing", "unread"]),
    path: z.string().nullable(),
    file: fileChanged.exactOptional(),
  }),
]);

export type ThreadPlace = z.infer<typeof threadPlace>;

// Places the threads on the lines here, by git alone, so that they follow the files as they change.
export const threadPlacesRpc = defineRpc({
  name: "pull-request.places",
  input: z.object({
    directory: z.string(),
    head: hash,
    base: hash,
    threads: z
      .array(
        z.object({
          id: z.string(),
          position,
          // Its file's version, as worktree.versions gives it, that it's to say whether that's changed since.
          version: z.string().exactOptional(),
        }),
      )
      .readonly(),
    // Where the review has the branch leave its base: none where it has no base.
    reviewBase: mergeBase.nullable(),
    hideWhitespace,
  }),
  // By the thread's id.
  output: z.object({ places: z.array(z.tuple([z.string(), threadPlace])) }),
});

// The line a thread's on in the diff between two commits: the path the diff lists its file at, and its
// number, on the new side, where the commit the diff goes to has it, and else on the old.
const placeBetween = z.object({
  path: z.string(),
  side: z.enum(["old", "new"]),
  line: lineNumber,
  // Whether the diff changes any of the thread's lines, from as it was made on them.
  isChanged: z.boolean(),
});

export type PlaceBetween = z.infer<typeof placeBetween>;

// Places the threads on the lines of the diff between two commits, as of one that changed a thread's
// line, whose older side has it, though neither the worktree nor HEAD does.
export const threadsBetweenRpc = defineRpc({
  name: "pull-request.places-between",
  input: z.object({
    directory: z.string(),
    head: hash,
    base: hash,
    threads: z.array(z.object({ id: z.string(), position })).readonly(),
    from: hash.nullable(),
    to: hash,
    hideWhitespace,
  }),
  // By the thread's id, of those whose line the diff has.
  output: z.object({ places: z.array(z.tuple([z.string(), placeBetween])) }),
});

// Resolves a thread, or unresolves it, which done again changes nothing.
export const resolveThreadRpc = defineRpc({
  name: "pull-request.resolve",
  input: z.object({ pullRequest, thread: z.string(), isResolved: z.boolean() }),
  output: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("done") }),
    ...gitHubFailure.options,
  ]),
});

// Tells of each thread that any of the host's clients has resolved, or unresolved, once GitHub has it so, so
// that the others needn't read it to show it.
export const resolvedRpc = defineSubscription({
  name: "pull-request.resolved",
  input: z.object({}),
  event: z.object({ thread: z.string(), isResolved: z.boolean() }),
});
