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

  const { pullRequest, thread, where } = unsaved.writing;

  return where === "review" ? [] : [{ id: unsavedId, pullRequest, thread, body: unsaved.text }];
}
