import { createContext } from "react";

import type { CommentTarget, Editing, MergeBase, ReviewComment } from "./comments";
import type { CommentKey } from "./focus-into";
import type { FileComments } from "./placing";
import type { Questions } from "./questions";

// A comment or thread the view's been asked to show, as a new request each time it's asked.
export interface Revealing {
  key: CommentKey;
}

// What a diff's lines are commented on with: what shows under the lines of the diffs of the file at
// the path, of the comments pending and the one being written, on the lines theirs are now, the same
// each time for the same file, whether any comment is on the file, or being written on it, the
// comment being written, if any, the comment to show, if any, what starts, edits, saves, cancels
// and deletes them, and asks before it deletes one, and what moves focus from one to the next. What's
// written of the comment being written is kept apart from where it's written, which goes while its
// line is changed or removed, as when an agent changes the file, and comes back with what's written.
export interface Review {
  // The merge base of the branch the review is of, if it has one, once it's read, whose lines can be
  // commented on in the committed diffs that go from it.
  base: MergeBase | undefined;
  commentsIn: (path: string) => FileComments;
  commentedOn: (path: string) => boolean;
  editing: Editing | undefined;
  revealing: Revealing | undefined;
  // With its key, focus goes back to the lines once the comment's saved or left.
  onStart: (target: CommentTarget, keyed?: boolean) => void;
  // With its key, focus goes back to the comment.
  onEdit: (comment: ReviewComment, where: Editing["where"], keyed?: boolean) => void;
  written: () => string;
  onWrite: (text: string) => void;
  onCancel: () => void;
  onSave: (text: string) => void;
  onDelete: (id: number) => void;
  // Moves focus to the comment after the one last visited, 1, or before it, -1.
  onStep: (by: 1 | -1) => boolean;
  // Has the comment be the one last visited.
  onVisit: (key: CommentKey) => void;
  questions: Questions;
}

// A view's, while its lines can be commented on.
export const ReviewContext = createContext<Review | undefined>(undefined);

// What the committed files' diffs a view shows go from, if anything: the commit, or the tree of the
// worktree as it was reviewed.
export const DiffedFromContext = createContext<string | null | undefined>(undefined);
