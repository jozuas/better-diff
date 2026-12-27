import type { Confirmation } from "./confirmation";
import type { ControlsStore } from "./controls";
import type { CommentKey } from "./focus-into";
import type { MessageKey } from "./list-focus";

// What asks before something that loses work is done: a button's first press arms it, and its second
// does it, as confirmation has it. The state has which button is armed, if any.
export interface Questions extends Pick<ControlsStore, "state" | "subscribe"> {
  ask: (button: string, run: () => void) => void;
  // Takes back the question an armed button asks, if one does, and says whether one did.
  cancel: () => boolean;
}

// Asks before running what's done at once, rather than what takes a while. Once a key is pressed, rather
// than the pointer, as `isKeyed` says, it answers only what has shown for long enough to be read.
export function askWith(
  { press }: Pick<Confirmation, "press">,
  isKeyed: () => boolean,
): Questions["ask"] {
  return (button, run) => {
    press(
      button,
      true,
      async () => {
        run();
        await Promise.resolve();
      },
      isKeyed(),
    );
  };
}

// Where a comment's shown, or a reply, with its own button that deletes it: under its line, by its
// thread's row in the sidebar, or in the review.
type Shown = "line" | "list" | "review";

// What tells the button that deletes the comment, or the reply, where it's shown, apart from the
// panel's other buttons.
export function deleteButton(where: Shown, id: CommentKey | MessageKey): string {
  return `comment:${where}:${String(id)}`;
}

// The review's button that discards it.
export const discardReview = "review:discard";
