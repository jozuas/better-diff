import type { CommandIn } from "./keymap";

// What keys do with focus in a thread of the pull request under its line.
export interface ThreadKeys {
  canReply: boolean;
  canResolve: boolean;
  isResolved: boolean;
  // Whether it's folded, as only a resolved one is.
  isFolded: boolean;
  // Moves focus to the unresolved thread after it, 1, or before it, -1.
  onStep: (by: 1 | -1) => boolean;
  // Moves focus back to the lines it's on, selected.
  onLines: () => void;
  onReply: () => void;
  // Resolves it, or unresolves it.
  onResolve: () => void;
  onFold: (isFolded: boolean) => void;
  // Opens it on GitHub.
  onGitHub: () => void;
}

const threadCommands: Record<CommandIn<"thread">, (keys: ThreadKeys) => void> = {
  nextThread: ({ onStep }) => {
    onStep(1);
  },
  previousThread: ({ onStep }) => {
    onStep(-1);
  },
  toLines: ({ onLines }) => {
    onLines();
  },
  reply: ({ canReply, onReply }) => {
    if (canReply) {
      onReply();
    }
  },
  resolve: ({ canResolve, onResolve }) => {
    if (canResolve) {
      onResolve();
    }
  },
  unfold: ({ isFolded, onFold }) => {
    if (isFolded) {
      onFold(false);
    }
  },
  fold: ({ isResolved, isFolded, onFold, onLines }) => {
    if (isResolved && !isFolded) {
      onFold(true);
    } else {
      onLines();
    }
  },
  onGitHub: ({ onGitHub }) => {
    onGitHub();
  },
};

// Does what the command does with focus on the thread itself, or on one of its buttons, which Enter
// presses, and says whether it's the thread's to do.
export function threadCommand(
  command: CommandIn<"thread">,
  own: boolean,
  keys: ThreadKeys,
): boolean {
  if (command === "reply" && !own) {
    return false;
  }

  threadCommands[command](keys);

  return true;
}
