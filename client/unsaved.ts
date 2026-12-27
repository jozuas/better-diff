import type { Reply } from "../shared/replies";
import type { ReviewComment } from "../shared/review";
import type { BeingWritten, HeldDraft } from "./being-written";

// What's being written, a comment, a reply, or an edit of either, with what it says, where that isn't
// saved: it isn't pending, so it goes nowhere with the review.
export interface Unsaved {
  writing: BeingWritten;
  text: string;
}

// The same, of what's being written, once the text is what's written of it, where leaving it loses words.
export function unsavedOf({ writing, losing }: HeldDraft, text: string): Unsaved | undefined {
  return losing === "same" ? undefined : { writing, text };
}

function kindOf({ writing }: Unsaved): "comment" | "reply" | "edit" {
  if (writing.id !== undefined) {
    return "edit";
  }

  return "target" in writing ? "comment" : "reply";
}

// What the review marks it with, where it lists it.
export function unsavedMark(unsaved: Unsaved | undefined): string {
  return unsaved?.writing.id === undefined ? "Not added yet" : "Not saved yet";
}

// What's said of it as the review goes without it.
export function unsavedNote(unsaved: Unsaved | undefined): string[] {
  return unsaved === undefined
    ? []
    : [`1 ${kindOf(unsaved)} you're still writing isn't part of it`];
}

// What a review with nothing to post needs, which saving what's being written gives it, if it's new.
export function needsSaid(unsaved: Unsaved | undefined): string {
  const kind = unsaved === undefined ? "edit" : kindOf(unsaved);

  return kind === "edit"
    ? "Needs a comment or a message"
    : `Add the ${kind} you're writing, or a message`;
}

// What a review that's first for an agent needs, with no comment to send it one.
export function agentNeedsSaid(unsaved: Unsaved | undefined): string {
  return unsaved !== undefined && kindOf(unsaved) === "comment"
    ? "Add the comment you're writing to send it to an agent"
    : "Comment on a line to send it to an agent";
}

// The ID it's listed by among those pending, which none of those has.
export const unsavedId = 0;

// Those listed, by the ID of each, with what's being written, if it's among them, first.
export function unsavedFirst<Listed>(
  listed: readonly Listed[],
  idOf: (each: Listed) => number,
): Listed[] {
  function isUnsaved(each: Listed): boolean {
    return idOf(each) === unsavedId;
  }

  return [...listed.filter(isUnsaved), ...listed.filter((each) => !isUnsaved(each))];
}

// The comment being written, as one of those the review lists, unless it's written in the review's own
// list.
export function unsavedComment(unsaved: Unsaved | undefined): ReviewComment[] {
  if (unsaved === undefined || !("target" in unsaved.writing)) {
    return [];
  }

  const { target, where } = unsaved.writing;

  return where === "list" ? [] : [{ ...target, id: unsavedId, body: unsaved.text }];
}

// The same, of the reply being written.
export function unsavedReply(unsaved: Unsaved | undefined): Reply[] {
  if (unsaved === undefined || !("thread" in unsaved.writing)) {
    return [];
  }

  const { thread, where } = unsaved.writing;

  return where === "review" ? [] : [{ id: unsavedId, pullRequest: "", thread, body: unsaved.text }];
}
