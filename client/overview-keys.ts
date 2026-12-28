import type { KeyboardFocus } from "./focus";
import { overDiffs } from "./focus-stops";
import type { CommandIn } from "./keymap";

// What keys act on with focus in a part of a pull request's overview, or in a commit's bar.
export interface OverviewKeys {
  // Its index among the parts.
  part: number;
  focus: Pick<KeyboardFocus, "toBarBy" | "toFileBy" | "toSidebarFrom">;
  // Shows all of its text, or only its start, where its start isn't all.
  onMore: (() => void) | undefined;
  // Moves focus into what's changed since the viewer's review, where it says anything has.
  onSince: (() => void) | undefined;
  // Opens it on GitHub, where it has a page there.
  onGitHub: (() => void) | undefined;
}

// Moves focus on through the overview's parts and the view's bars, or to the first file's.
function moving(by: "toBarBy" | "toFileBy", step: 1 | -1) {
  return ({ part, focus }: OverviewKeys): void => {
    focus[by]([overDiffs, part], step);
  };
}

const overviewCommands: Record<CommandIn<"overview">, (keys: OverviewKeys) => void> = {
  down: moving("toBarBy", 1),
  up: moving("toBarBy", -1),
  fileDown: moving("toFileBy", 1),
  fileUp: moving("toFileBy", -1),
  out: ({ focus }) => {
    focus.toSidebarFrom();
  },
  into: ({ onSince }) => {
    onSince?.();
  },
  more: ({ onMore }) => {
    onMore?.();
  },
  onGitHub: ({ onGitHub }) => {
    onGitHub?.();
  },
};

// Does what the command does with focus in the part, and says that it's the part's to do.
export function overviewCommand(command: CommandIn<"overview">, keys: OverviewKeys): boolean {
  overviewCommands[command](keys);

  return true;
}
