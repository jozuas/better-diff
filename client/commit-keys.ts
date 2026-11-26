import { isGroupOpen } from "./groups";
import type { CommitGroup, Open } from "./groups";
import type { CommandIn } from "./keymap";
import { moving } from "./sidebar-keys";
import type { Sidebar } from "./sidebar-keys";
import { commitOfStop } from "./sidebar-stops";
import type { SidebarStop } from "./sidebar-stops";
import type { Narrowed } from "./tab-state";

// What keys in a commit's row, or the row that lists more commits, act with.
export interface CommitKeys {
  stop: SidebarStop;
}

// What a group of commits' heading narrows the committed files to, once it's pressed: all that's
// new on the base, or for the head's own commits, nothing.
export function headingNarrows(group: CommitGroup): Narrowed | undefined {
  return group === "newOnBase" ? "newOnBase" : undefined;
}

// Whether a group of commits' heading shows as open: what's new on the base's does, while the
// committed files are narrowed to all of it and their view is open.
export function sectionOpen(
  group: CommitGroup,
  narrowed: Narrowed | undefined,
  open: Open | undefined,
): boolean {
  return group === "newOnBase" && narrowed === "newOnBase" && isGroupOpen(open, "committed");
}

// The hash of the commit selected in the group, if one is.
export function selectedIn(narrowed: Narrowed | undefined, group: CommitGroup): string | undefined {
  // Stryker disable next-line ConditionalExpression,StringLiteral: all that's new on the base has no group, so it's never one selected in a group all the same.
  return narrowed !== undefined && narrowed !== "newOnBase" && narrowed.group === group
    ? narrowed.hash
    : undefined;
}

// What each command does with focus in a commit's row, and whether it does anything.
const commitCommands: Record<CommandIn<"commit">, (row: CommitKeys & Sidebar) => boolean> = {
  down: moving(1, false),
  up: moving(-1, false),
  groupDown: moving(1, true),
  groupUp: moving(-1, true),
  into: ({ stop, list, focus }) => {
    const commit = commitOfStop(stop);

    if (commit === undefined) {
      return false;
    }

    const shown =
      selectedIn(list.narrowed, commit.group) === commit.hash &&
      isGroupOpen(list.open, "committed");

    if (!shown) {
      list.onNarrow?.(commit);
    }

    focus.toGroup("committed", shown);

    return true;
  },
  none: ({ stop, list }) => {
    if (commitOfStop(stop) === undefined) {
      return false;
    }

    list.onNarrow?.();

    return true;
  },
};

// Does what the command does with focus in the row of a commit, or the one that lists more, and says
// whether it did anything: ↓ and ↑ move focus on through the sidebar, selecting the commit of each
// row they reach, Alt+↓ and Alt+↑ move it from heading to heading, → moves focus into the commit's
// files' diffs, selecting it first if it isn't, and Escape selects none again.
export function commitKey(
  command: CommandIn<"commit">,
  row: CommitKeys,
  sidebar: Sidebar,
): boolean {
  return commitCommands[command]({ ...row, ...sidebar });
}
