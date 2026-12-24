import type { GroupName, OpenFile } from "./groups";
import type { CommandIn } from "./keymap";
import { fileShowing } from "./review-list";
import type { ListedComment } from "./review-list";

// The review of the comments pending, as keys anywhere in the panel act on it. Each says whether it
// did anything, as while no comment is pending it can't.
export interface ReviewTargets {
  // Opens the review.
  open: () => boolean;
  // Moves focus to the comment after the last one it was on, 1, or before it, -1.
  step: (by: 1 | -1) => boolean;
}

// The review, with what does each, while something can, until the function adding it returns is
// called.
export interface ReviewKeys extends ReviewTargets {
  addOpener: (open: () => void) => () => void;
  addSteps: (step: ReviewTargets["step"]) => () => void;
}

// What was last added, until the function adding it returned is called.
function latest<Added>() {
  let last: Added | undefined;

  return {
    now: () => last,
    add: (added: Added) => {
      last = added;

      return () => {
        if (last === added) {
          last = undefined;
        }
      };
    },
  };
}

export function reviewKeys(): ReviewKeys {
  const opener = latest<() => void>();
  const steps = latest<ReviewTargets["step"]>();

  return {
    open: () => {
      const open = opener.now();

      open?.();

      return open !== undefined;
    },
    step: (by) => steps.now()?.(by) === true,
    addOpener: opener.add,
    addSteps: steps.add,
  };
}

// The comment focus was last on, or asked to move to: its ID, and its index then among those the
// review lists.
export interface Visited {
  id: number;
  index: number;
}

// Where focus moves to a comment: the comment as visited then, and the file whose diff shows it.
export interface Visit extends Visited {
  file: OpenFile;
}

type Files = Readonly<Record<GroupName, readonly string[]>>;

// The comments the review lists that a diff shows of the files the groups list, if they're listed
// yet, in its order.
function visits(listed: readonly ListedComment[], files: Files | undefined): Visit[] {
  return listed.flatMap((each, index) => {
    const file = files === undefined ? undefined : fileShowing(each, files);

    return file === undefined ? [] : [{ id: each.comment.id, index, file }];
  });
}

// The comment with the ID as visited, among those the review lists.
export function visitOf(listed: readonly ListedComment[], id: number): Visited {
  return { id, index: listed.findIndex(({ comment }) => comment.id === id) };
}

// The comment after the one last visited, 1, or before it, -1, of those the review lists, in its
// order, but for those no diff shows of the files the groups list, from either end on to the other.
// Without one visited, the first, or the last, and once it's gone, the one that took its place, or
// the one before that.
export function commentAfter(
  listed: readonly ListedComment[],
  files: Files | undefined,
  visited: Visited | undefined,
  by: 1 | -1,
): Visit | undefined {
  const at = listed.findIndex(({ comment }) => comment.id === visited?.id);
  const shown = visits(listed, files);
  // Just before the place it had, or the first, where it isn't there.
  const from = at === -1 ? (visited?.index ?? 0) - 0.5 : at;

  return by === 1
    ? (shown.find(({ index }) => index > from) ?? shown[0])
    : (shown.findLast(({ index }) => index < from) ?? shown.at(-1));
}

// What keys do with focus in a comment pending under its line.
export interface CommentKeys {
  // Moves focus to the comment after it, 1, or before it, -1.
  onStep: (by: 1 | -1) => boolean;
  // Moves focus back to the lines it's on, selected.
  onLines: () => void;
  onEdit: () => void;
  // Deletes it, once confirmed.
  onDelete: () => void;
}

const commentCommands: Record<CommandIn<"comment">, (keys: CommentKeys) => void> = {
  nextComment: ({ onStep }) => {
    onStep(1);
  },
  previousComment: ({ onStep }) => {
    onStep(-1);
  },
  toLines: ({ onLines }) => {
    onLines();
  },
  edit: ({ onEdit }) => {
    onEdit();
  },
  delete: ({ onDelete }) => {
    onDelete();
  },
};

// Does what the command does with focus on the comment itself, or on one of its buttons, which Enter
// presses, and says whether it did anything.
export function commentCommand(
  command: CommandIn<"comment">,
  own: boolean,
  keys: CommentKeys,
): boolean {
  if (command === "edit" && !own) {
    return false;
  }

  commentCommands[command](keys);

  return true;
}
