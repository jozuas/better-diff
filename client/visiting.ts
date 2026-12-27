import type { ReviewChange } from "../shared/review";
import { isSameFocus } from "./file-place";
import type { FocusedAt } from "./file-place";
import type { KeyboardFocus } from "./focus";
import type { CommentKey } from "./focus-into";
import type { OpenFile } from "./groups";
import { inPlaces, visitAfter, visitFrom, visitOf } from "./review-keys";
import type { Visitable, Visited } from "./review-keys";

type Focus = Pick<KeyboardFocus, "toComment" | "showComment">;

// Moves focus to the comment the change adds, once it shows, unless its key started it, `keyed`, as
// focus goes back to its lines then.
export function toWritten(
  focus: Pick<KeyboardFocus, "backToComment">,
  change: ReviewChange,
  keyed: boolean,
): void {
  if (change.kind === "add" && !keyed) {
    focus.backToComment(change.comment.id);
  }
}

// What's listed now that keys visit, and what opens a file.
export interface Listed {
  listed: readonly Visitable[];
  onOpen: (file: OpenFile) => void;
}

// What moves focus through what's listed, and what has one of them be the one last visited, from which
// it moves on while focus is in no file.
export interface Visiting {
  // Moves focus to the one after where focus is, 1, or before it, -1, and says whether there's one.
  onStep: (by: 1 | -1) => boolean;
  onVisit: (key: CommentKey) => void;
}

// What moves focus through the comments the review lists, or the pull request's threads, in the order of
// their places, each in its file's diff, which it opens while that doesn't show, from where focus is in
// the files, if it's in one, or else from the one last visited, as while focus is still where it was
// when it was asked to move to that, until that shows.
export function visiting(
  focus: Pick<Focus, "toComment">,
  now: () => Listed,
  focusedAt: () => FocusedAt | undefined,
): Visiting {
  let visited: Visited | undefined;
  let leaving: FocusedAt | undefined;

  return {
    onStep: (by) => {
      const { listed: unordered, onOpen } = now();
      const listed = inPlaces(unordered);
      const from = focusedAt();
      const moves = from !== undefined && !(leaving !== undefined && isSameFocus(from, leaving));
      const next = moves ? visitFrom(listed, from, by) : visitAfter(listed, visited, by);

      if (next === undefined) {
        return false;
      }

      leaving = from;
      visited = next;
      focus.toComment(next.key, next.file, () => {
        onOpen(next.file);
      });

      return true;
    },
    onVisit: (key) => {
      leaving = undefined;
      visited = visitOf(inPlaces(now().listed), key);
    },
  };
}

// A comment or thread the view's been asked to show, as a new request each time it's asked.
export interface Revealing {
  key: CommentKey;
}

// How many milliseconds one shown stands out for.
const revealedFor = 3000;

// Shows a comment or a thread in the file whose diff has its lines, which it opens, and moves focus to
// it, or leaves that where it is.
type Reveal = (
  key: CommentKey,
  file: OpenFile,
  open: (file: OpenFile) => void,
  focuses?: boolean,
) => void;

// What shows a comment the review lists, or a thread the sidebar does, in its diff, and moves focus to it
// once the review closes, which has focus until then: it stands out for a moment, as `onRevealing` is
// told, and the diff is waited for no longer than that to show one that's left focus where it is.
export function revealer(focus: Focus, onRevealing: (revealing?: Revealing) => void): Reveal {
  let last: Revealing | undefined;

  return (key, file, open, focuses = true) => {
    const asked = { key };

    last = asked;
    open(file);
    onRevealing(asked);
    setTimeout(() => {
      if (last !== asked) {
        return;
      }

      if (focuses) {
        focus.toComment(key, file, () => {}, true);
      } else {
        setTimeout(focus.showComment(key, file), revealedFor);
      }
    }, 0);
    setTimeout(() => {
      if (last === asked) {
        onRevealing();
      }
    }, revealedFor);
  };
}
