import { verdict } from "../shared/posting";
import type { Verdict } from "../shared/posting";
import type { CommandIn } from "./keymap";
import { moveIn } from "./list-focus";
import type { ItemMoves } from "./list-focus";

// What keys do in the review's message.
interface MessageKeys {
  // Whether the caret is at its end, and whether it's at its start, under something that can be pressed.
  isAtEnd: boolean;
  isUnderNotices: boolean;
  // Presses the review's first button, or answers what it asks.
  onSubmit: () => void;
  // Moves focus on to what's under it.
  onList: () => void;
  // Moves focus to that.
  onNotices: () => void;
}

// Does what the command does in the review's message, and says whether it did anything: before its end,
// ↓ moves the caret, and so does ↑ after its start.
export function messageCommand(
  command: CommandIn<"message">,
  { isAtEnd, isUnderNotices, onSubmit, onList, onNotices }: MessageKeys,
): boolean {
  const moves = {
    submit: onSubmit,
    intoList: isAtEnd ? onList : undefined,
    intoNotices: isUnderNotices ? onNotices : undefined,
  };

  moves[command]?.();

  return moves[command] !== undefined;
}

// The verdict that's so many places after the one given in the order they're shown in, or before it,
// round from the last to the first.
function verdictFrom(from: Verdict, by: 1 | -1): Verdict {
  const { options } = verdict;

  return options.at((options.indexOf(from) + by) % options.length) ?? from;
}

// What keys do with focus on the review's verdict.
interface VerdictKeys extends Pick<ItemMoves, "order" | "focus"> {
  verdict: Verdict;
  onVerdict: (verdict: Verdict) => void;
  onSubmit: () => void;
}

const verdictCommands: Record<CommandIn<"verdict">, (keys: VerdictKeys) => void> = {
  nextVerdict: ({ verdict: from, onVerdict }) => {
    onVerdict(verdictFrom(from, 1));
  },
  previousVerdict: ({ verdict: from, onVerdict }) => {
    onVerdict(verdictFrom(from, -1));
  },
  submit: ({ onSubmit }) => {
    onSubmit();
  },
  down: ({ order, focus }) => {
    moveIn({ order, focus, place: "verdict" }, 1);
  },
  up: ({ focus }) => {
    focus.to("message");
  },
};

// Does what the command does with focus on the review's verdict, and says it did something.
export function verdictCommand(command: CommandIn<"verdict">, keys: VerdictKeys): boolean {
  verdictCommands[command](keys);

  return true;
}

// What keys do in what the review says over its message: move focus to the button or link after the one
// with focus, 1, or before it, -1, which says whether there's one, and to the message.
interface NoticesKeys {
  onStep: (by: 1 | -1) => boolean;
  onMessage: () => void;
}

// Does what the command does there: past the last, moves focus to the message under it.
export function noticesCommand(
  command: CommandIn<"notices">,
  { onStep, onMessage }: NoticesKeys,
): void {
  if (command === "up") {
    onStep(-1);
  } else if (!onStep(1)) {
    onMessage();
  }
}
