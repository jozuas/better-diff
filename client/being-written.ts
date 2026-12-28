import type { Reply } from "../shared/replies";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import { losesWords } from "./drafts";
import type { FileInto } from "./focus-into";
import { isSameLine } from "./numbering";
import type { PullThreads } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import type { Replying } from "./replying";
import type { Opens } from "./review-list";
import type { FileComments } from "./under-line";

// What's being written, one at a time: a comment, or a reply to a thread of the pull request, or an
// edit of either.
export type BeingWritten = Editing | Replying;

// What says where something under a line is, as what's being written is: the lines it's on, or the thread
// it's in, by its ID.
export type Placed = Pick<Editing, "target" | "where"> | Pick<Replying, "thread" | "where">;

// What's being written, with what's written of it, and whether leaving it loses any words: none, as
// "same" as what was kept, or some, as it's "changed", or some, as it has "asked" whether to
// discard.
export interface Held {
  writing: BeingWritten;
  text: string;
  losing: "same" | "changed" | "asked";
}

interface Nothing {
  writing: undefined;
  text: "";
  losing: "same";
}

// What's being written, if anything is.
export type HeldDraft = Held | Nothing;

export const nothingWritten: HeldDraft = { writing: undefined, text: "", losing: "same" };

export function commentIn(writing: BeingWritten | undefined): Editing | undefined {
  return writing !== undefined && "target" in writing ? writing : undefined;
}

export function replyIn(writing: BeingWritten | undefined): Replying | undefined {
  return writing !== undefined && "thread" in writing ? writing : undefined;
}

// What's being written, once the text is what's written of it.
export function writtenOf(writing: BeingWritten, text: string): HeldDraft {
  const losing = losesWords({ kept: writing.said, text }) ? "changed" : "same";

  return { writing, text, losing };
}

// The draft once it's left: nothing, but where that loses words, and it hasn't asked whether to
// discard them yet, it as it asks.
export function leftOrAsked(draft: HeldDraft): HeldDraft {
  return draft.losing === "changed" ? { ...draft, losing: "asked" } : nothingWritten;
}

export function isOnSameLine(one: CommentTarget, other: CommentTarget): boolean {
  return one.path === other.path && isSameLine(one, other);
}

// Whether the two are of the same comment or reply: edits of one, or new ones on the same line, or
// to the same thread, wherever each is written.
function isSameWritten(one: BeingWritten, other: BeingWritten): boolean {
  if ("target" in one) {
    return (
      "target" in other &&
      one.id === other.id &&
      (one.id !== undefined || isOnSameLine(one.target, other.target))
    );
  }

  return "thread" in other && one.id === other.id && one.thread === other.thread;
}

// Whether the next is written in the box that has what's being written.
export function isInItsBox(writing: BeingWritten | undefined, next: BeingWritten): boolean {
  return writing !== undefined && isSameWritten(writing, next) && writing.where === next.where;
}

interface Started {
  draft: HeldDraft;
  aside: Held | undefined;
}

// What's written goes on as the next, the same one started again: over what it was started over, and a comment
// for the pull request that one's for, if it's for one.
function goingOn(writing: BeingWritten, next: BeingWritten): BeingWritten {
  const now = writing.said === undefined ? next : { ...next, said: writing.said };

  return "target" in writing && "target" in now && writing.pullRequest !== undefined
    ? { ...now, pullRequest: writing.pullRequest }
    : now;
}

// The draft once the next is started, and the one there was, where that would lose words, to be set
// aside. The same one started again goes on with what's written of it, in the box, and on the lines,
// it's started in now.
export function startedFrom(held: HeldDraft, next: BeingWritten): Started {
  const { writing, text, losing } = held;

  if (losing !== "same" && isSameWritten(writing, next)) {
    return { draft: writtenOf(goingOn(writing, next), text), aside: undefined };
  }

  return {
    draft: writtenOf(next, next.said ?? ""),
    aside: losing === "same" ? undefined : held,
  };
}

// What an edit is once what it's of is no longer pending as it was: a new one, under its line, or to its
// thread, where that's written, as the review has no new one written in it.
function anew(writing: BeingWritten): BeingWritten {
  if ("target" in writing) {
    const { target, pullRequest } = writing;

    return {
      target,
      id: undefined,
      where: "line",
      ...(pullRequest !== undefined && { pullRequest }),
    };
  }

  const where = writing.where === "list" ? "list" : "line";

  return { ...writing, id: undefined, said: "", where };
}

// The draft while the comments and the replies are those pending: an edit of one that isn't any
// more, or says something else since, as once it's sent, or deleted or edited on another client, goes on
// as a new one, or where that loses nothing, ends.
export function stillWritten(
  draft: HeldDraft,
  { comments, replies }: { comments: readonly ReviewComment[]; replies: readonly Reply[] },
): HeldDraft {
  const { writing, text, losing } = draft;

  if (writing?.id === undefined) {
    return draft;
  }

  const pending: readonly { id: number; body: string }[] = "target" in writing ? comments : replies;

  if (pending.some(({ id, body }) => id === writing.id && body === writing.said)) {
    return draft;
  }

  return losing === "same" ? nothingWritten : { writing: anew(writing), text, losing };
}

// The file whose diff shows what's under a line, if one does: that of its thread, as it's listed, or the
// one that shows the lines a comment's on, as `fileOf` finds.
export function draftFile(
  writing: Placed,
  threads: readonly Pick<ListedThread, "thread" | "file">[],
  fileOf: (target: CommentTarget) => FileInto | undefined,
): FileInto | undefined {
  return "target" in writing
    ? fileOf(writing.target)
    : threads.find(({ thread }) => thread.id === writing.thread)?.file;
}

// What tells which diff shows what's under a line, while any of it is still to be read.
interface StillRead {
  // The pull request's threads, and where each is here, once that's known.
  threads: readonly Pick<ListedThread, "thread" | "place">[];
  isReadingThreads: boolean;
  // The diffs of the files comments are on, and the branch's.
  isReadingDiffs: boolean;
  // The files the groups list, once they are, of which the branch's may be still.
  listed: Pick<Opens, "isReading"> | undefined;
}

// Whether it's still being read which diff shows what's under a line, so that one may that isn't known
// to: a thread, and where that is here, or the diffs of the file a comment's on, and whether a group
// lists it.
export function isStillRead(
  writing: Placed,
  { threads, isReadingThreads, isReadingDiffs, listed }: StillRead,
): boolean {
  if (listed?.isReading === true) {
    return true;
  }

  return "target" in writing
    ? isReadingDiffs
    : isReadingThreads ||
        threads.some(({ thread, place }) => thread.id === writing.thread && place === undefined);
}

// What shows what's being written, and tells whether it's known to.
interface ShownBy {
  // Whether its box shows.
  isShown: boolean;
  // Whether the files the groups list are known.
  isListed: boolean;
  // What's being written on a line of the file at the path, as its diffs show it.
  commentsIn: (path: string) => Pick<FileComments, "editing">;
  // The pull request's threads that show in diffs, and whether its tab lists one, by its ID.
  threads: Pick<PullThreads, "onLines" | "onFiles">;
  isInTab: (thread: string) => boolean;
  // The file whose diff shows what's written, if one that's listed does, and whether it's still being
  // read which does.
  fileOf: (writing: BeingWritten) => FileInto | undefined;
  isReading: (writing: BeingWritten) => boolean;
}

// Whether nothing can show what's being written, as once its line is gone from its file, or its thread
// from its line, or from the pull request's tab where it's written there, or none of the files listed
// shows it. Not while it's still being read whether one does.
export function isNowhere(
  { writing }: HeldDraft,
  { isShown, isListed, commentsIn, threads, isInTab, isReading, fileOf }: ShownBy,
): boolean {
  if (writing === undefined || isShown) {
    return false;
  }

  const isKnown = isListed && !isReading(writing);
  const isUnlisted = isKnown && fileOf(writing) === undefined;

  if ("target" in writing) {
    return (
      writing.where === "line" &&
      (isUnlisted || commentsIn(writing.target.path).editing === undefined)
    );
  }

  const inDiffs = [...threads.onLines, ...threads.onFiles];
  const isInDiff = !isUnlisted && inDiffs.some(({ thread }) => thread.id === writing.thread);

  return isKnown && !(writing.where === "line" ? isInDiff : isInTab(writing.thread));
}
