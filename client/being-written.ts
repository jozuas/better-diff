import type { Reply } from "../shared/replies";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import { losesWords } from "./drafts";
import type { FileInto } from "./focus-into";
import { isSameLine } from "./numbering";
import { writtenNowhere } from "./placing";
import type { WrittenNowhere } from "./placing";
import type { ListedThread } from "./pull-threads";
import { replyNowhere } from "./replying";
import type { Replying } from "./replying";
import type { FileComments, ThreadOnLines } from "./under-line";

// What's being written, one at a time: a comment, or a reply to a thread of the pull request, or an
// edit of either.
export type BeingWritten = Editing | Replying;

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

function isOnSameLine(one: CommentTarget, other: CommentTarget): boolean {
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

// The draft once the next is started: that, but where it would lose words, the one there is, as it
// asks whether to discard them. The same one started again goes on with what's written of it, in
// the box, and on the lines, it's started in now. And as there's no box to finish one in that shows
// `nowhere`, as its line's gone, a new one goes on with its words.
export function startedFrom(draft: HeldDraft, next: BeingWritten, nowhere: boolean): HeldDraft {
  const { writing, text, losing } = draft;

  if (losing === "same") {
    return { writing: next, text: next.said ?? "", losing };
  }

  if (isSameWritten(writing, next)) {
    return writtenOf(writing.said === undefined ? next : { ...next, said: writing.said }, text);
  }

  return nowhere && next.id === undefined ? writtenOf(next, text) : { ...draft, losing: "asked" };
}

// What an edit is once what it's of is no longer pending: a new one in its place, under its line,
// or to its thread, where that's written, as the review has no new one written in it.
function anew(writing: BeingWritten): BeingWritten {
  if ("target" in writing) {
    return { target: writing.target, id: undefined, where: "line" };
  }

  const where = writing.where === "list" ? "list" : "line";

  return { ...writing, id: undefined, said: "", where };
}

// The draft while the comments and the replies are those pending: an edit of one that isn't any
// more, as once it's sent, or deleted on another client, goes on as a new one, or where that loses
// nothing, ends.
export function stillWritten(
  draft: HeldDraft,
  { comments, replies }: { comments: readonly ReviewComment[]; replies: readonly Reply[] },
): HeldDraft {
  const { writing, text, losing } = draft;

  if (writing?.id === undefined) {
    return draft;
  }

  const pending: readonly { id: number }[] = "target" in writing ? comments : replies;

  if (pending.some(({ id }) => id === writing.id)) {
    return draft;
  }

  return losing === "same" ? nothingWritten : { writing: anew(writing), text, losing };
}

// The file whose diff shows what's being written under its line, if one does: that of its thread,
// as it's listed, or the one that shows the lines a comment's on, as `fileOf` finds.
export function draftFile(
  writing: BeingWritten,
  threads: readonly Pick<ListedThread, "thread" | "file">[],
  fileOf: (target: CommentTarget) => FileInto | undefined,
): FileInto | undefined {
  return "target" in writing
    ? fileOf(writing.target)
    : threads.find(({ thread }) => thread.id === writing.thread)?.file;
}

// What lists what's being written, where it can be written though no diff shows its line.
export type DraftList = "review" | "pull";

// What does, if anything: the review, for an edit of a comment, or for a reply, the pull request's
// tab, while that lists its thread, by its ID. A new comment is listed by neither.
export function draftList(
  writing: BeingWritten,
  isInTab: (thread: string) => boolean,
): DraftList | undefined {
  if ("target" in writing) {
    return writing.id === undefined ? undefined : "review";
  }

  return isInTab(writing.thread) ? "pull" : undefined;
}

interface ShownUnder {
  // What's being written on a line of the file at the path, as its diffs show it.
  commentsIn: (path: string) => Pick<FileComments, "editing">;
  // The pull request's threads that show under lines, and whether its tab lists one, by its ID, once
  // they've been read, which a reply waits for.
  onLines: readonly ThreadOnLines[];
  isInTab: (thread: string) => boolean;
  isReading: boolean;
  // The file whose diff shows what's written, if one that's listed does.
  fileOf: (writing: BeingWritten) => FileInto | undefined;
}

// What's being written, if anything, while no box shows it, as while its line is changed or removed,
// or its thread is on none now, or gone, or as it asks whether to discard it, while none of the files
// listed shows it: the bar under the diff says so, and asks, as its box can't.
export function shownNowhere(
  { writing, losing }: HeldDraft,
  { commentsIn, onLines, isInTab, isReading, fileOf }: ShownUnder,
): WrittenNowhere | undefined {
  const isUnlisted = losing === "asked" && fileOf(writing) === undefined;
  const reply = isReading ? undefined : replyIn(writing);

  return (
    writtenNowhere(commentIn(writing), isUnlisted ? undefined : commentsIn) ??
    replyNowhere(reply, isUnlisted ? [] : onLines, isInTab)
  );
}
