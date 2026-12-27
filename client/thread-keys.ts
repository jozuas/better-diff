import type { CommandIn } from "./keymap";

// What keys do with focus on a thread of the pull request, wherever it shows.
interface OnThread {
  canReply: boolean;
  canResolve: boolean;
  onReply: () => void;
  // Resolves it, or unresolves it.
  onResolve: () => void;
  // Asks which agent to send it to.
  onSend: () => void;
  // Opens the agent it was sent to, where there's one to.
  onAgent: (() => void) | undefined;
  // Opens it on GitHub.
  onGitHub: () => void;
}

function reply({ canReply, onReply }: OnThread): void {
  if (canReply) {
    onReply();
  }
}

const onThread: Record<
  "reply" | "comment" | "resolve" | "send" | "openAgent" | "onGitHub",
  (keys: OnThread) => void
> = {
  reply,
  comment: reply,
  resolve: ({ canResolve, onResolve }) => {
    if (canResolve) {
      onResolve();
    }
  },
  send: ({ onSend }) => {
    onSend();
  },
  openAgent: ({ onAgent }) => {
    onAgent?.();
  },
  onGitHub: ({ onGitHub }) => {
    onGitHub();
  },
};

// What they do with focus on one under its line.
export interface ThreadKeys extends OnThread {
  isResolved: boolean;
  // Whether it's folded, as only a resolved one is.
  isFolded: boolean;
  // Moves focus to the unresolved thread after it, 1, or before it, -1.
  onStep: (by: 1 | -1) => boolean;
  // Moves focus back to the lines it's on, selected.
  onLines: () => void;
  // Moves focus to its row in the sidebar, and says whether that lists it.
  onRow: () => boolean;
  onFold: (isFolded: boolean) => void;
  // Shows all of its comments, and all that they say, with what's folded in them.
  onWhole: () => void;
  // Folds that again, and says whether there was any to.
  onFoldBack: () => boolean;
}

const threadCommands: Record<CommandIn<"thread">, (keys: ThreadKeys) => void> = {
  ...onThread,
  nextThread: ({ onStep }) => {
    onStep(1);
  },
  previousThread: ({ onStep }) => {
    onStep(-1);
  },
  toLines: ({ onLines }) => {
    onLines();
  },
  unfold: ({ isFolded, onFold, onWhole }) => {
    if (isFolded) {
      onFold(false);
    } else {
      onWhole();
    }
  },
  fold: ({ isResolved, isFolded, onFoldBack, onRow, onFold, onLines }) => {
    if ((!isFolded && onFoldBack()) || onRow()) {
      return;
    }

    if (isResolved && !isFolded) {
      onFold(true);
    } else {
      onLines();
    }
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

// What moves focus through what the sidebar lists of the pull request.
interface PullMoves {
  // To what's after it, 1, or before it, -1, and to the section's heading there.
  onStep: (by: 1 | -1) => void;
  onSection: (by: 1 | -1) => void;
}

const pullMoves: Record<"down" | "up" | "groupDown" | "groupUp", (keys: PullMoves) => void> = {
  down: ({ onStep }) => {
    onStep(1);
  },
  up: ({ onStep }) => {
    onStep(-1);
  },
  groupDown: ({ onSection }) => {
    onSection(1);
  },
  groupUp: ({ onSection }) => {
    onSection(-1);
  },
};

// What keys do with focus on a thread the sidebar lists.
export interface ThreadItemKeys extends OnThread, PullMoves {
  // Moves focus to it in the diff that shows it, or where none does, unfolds it there.
  onShow: () => void;
  onFold: () => void;
  // Whether it's unfolded there, and what unfolds what its comments have folded then, and folds that again,
  // which says whether there was any to.
  isUnfolded: boolean;
  onUnfoldAll: () => void;
  onFoldBack: () => boolean;
}

const threadItemCommands: Record<CommandIn<"threadItem">, (keys: ThreadItemKeys) => void> = {
  ...onThread,
  ...pullMoves,
  show: ({ isUnfolded, onShow, onUnfoldAll }) => {
    if (isUnfolded) {
      onUnfoldAll();
    } else {
      onShow();
    }
  },
  fold: ({ isUnfolded, onFold, onFoldBack }) => {
    if (!isUnfolded || !onFoldBack()) {
      onFold();
    }
  },
};

// Does what the command does with focus on a thread the sidebar lists, or on one of its buttons, which
// Enter presses, and says whether it's the thread's to do.
export function threadItemCommand(
  command: CommandIn<"threadItem">,
  own: boolean,
  keys: ThreadItemKeys,
): boolean {
  if (command === "reply" && !own) {
    return false;
  }

  threadItemCommands[command](keys);

  return true;
}

// What they do with focus on what else it lists: a section's heading, a review, or what's at its top.
export interface PullItemKeys extends PullMoves {
  // Folds it, or unfolds it, moves focus into what it shows, and opens it on GitHub, where it does any.
  onFold?: (isFolded: boolean) => void;
  onInto?: (() => void) | undefined;
  onGitHub?: () => void;
}

const pullItemCommands: Record<CommandIn<"pullItem">, (keys: PullItemKeys) => void> = {
  ...pullMoves,
  unfold: ({ onFold, onInto }) => {
    onFold?.(false);
    onInto?.();
  },
  fold: ({ onFold }) => {
    onFold?.(true);
  },
  onGitHub: ({ onGitHub }) => {
    onGitHub?.();
  },
};

export function pullItemCommand(command: CommandIn<"pullItem">, keys: PullItemKeys): void {
  pullItemCommands[command](keys);
}
