import { verdict } from "../shared/posting";
import type { Verdict } from "../shared/posting";
import type { CommandIn } from "./keymap";
import { moveIn } from "./list-focus";
import type { ItemMoves } from "./list-focus";

// What keys do in the review's message.
interface MessageKeys {
  // Whether the caret is at its end.
  isAtEnd: boolean;
  // Presses the review's first button, or answers what it asks.
  onSubmit: () => void;
  // Moves focus on to what's under it.
  onList: () => void;
}

// Does what the command does in the review's message, and says whether it did anything: before its end,
// ↓ moves the caret.
export function messageCommand(
  command: CommandIn<"message">,
  { isAtEnd, onSubmit, onList }: MessageKeys,
): boolean {
  if (command === "submit") {
    onSubmit();

    return true;
  }

  if (isAtEnd) {
    onList();
  }

  return isAtEnd;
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
