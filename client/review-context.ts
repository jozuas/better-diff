import { createContext } from "react";

import type { CommentTarget, Editing, MergeBase, ReviewComment } from "./comments";
import type { Between } from "./committed-files";
import type { DraftBox } from "./drafts";
import type { LineChanges } from "./placing";
import type { Questions } from "./questions";
import type { FileComments } from "./under-line";
import type { Revealing, Visiting } from "./visiting";

// What a diff's lines are commented on with: what shows under the lines of the diffs of the file at
// the path, of the pull request's threads, the comments pending and the one being written, on the
// lines theirs are now, the same each time for the same file, whether any that has its line show is
// on the file, the comment being written, if any, the comment to show, if any, what starts, edits,
// saves, cancels and deletes them, and asks before it deletes one, and what moves focus from one to
// the next. Starting or editing one while another being written would lose what's written of it
// goes to that one instead.
export interface Review extends Visiting, DraftBox {
  // The merge base of the branch the review is of, if it has one, once it's read, whose lines can be
  // commented on in the committed diffs that go from it.
  base: MergeBase | undefined;
  commentsIn: (path: string) => FileComments;
  commentedOn: (path: string) => boolean;
  editing: Editing | undefined;
  // How the lines have changed that those were made on.
  changes: LineChanges;
  revealing: Revealing | undefined;
  // With its key, focus goes back to the lines once the comment's saved or left, and else to the
  // comment, or once it's left, to its hunk.
  onStart: (target: CommentTarget, keyed?: boolean) => void;
  onEdit: (comment: ReviewComment, where: Editing["where"]) => void;
  onSave: (text: string) => void;
  onDelete: (id: number) => void;
  // Asks which agent to send the one with the ID to, by itself.
  onSend: (id: number) => void;
  questions: Questions;
}

// A view's, while its lines can be commented on.
export const ReviewContext = createContext<Review | undefined>(undefined);

// What the committed files' diffs a view shows go between, if anything.
export const DiffedBetweenContext = createContext<Between | undefined>(undefined);
