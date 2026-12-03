import { commitView } from "./committed-files";
import { isGroupOpen } from "./groups";
import type { CommitGroup } from "./groups";
import type { CommandIn } from "./keymap";
import { narrowedOf } from "./selecting";
import { moving } from "./sidebar-keys";
import type { Sidebar } from "./sidebar-keys";
import { commitOfStop, isUncommittedRow } from "./sidebar-stops";
import type { SidebarStop } from "./sidebar-stops";
import type { Selected } from "./tab-state";

// What keys in a row of Commits act with: the uncommitted changes' row, a commit's, or the row that
// lists more commits.
export interface CommitKeys {
  stop: SidebarStop;
}

// What a group of commits' heading selects, once it's pressed: all that's new on the base, or for
// the head's own commits, all of them.
export function headingSelects(group: CommitGroup): Selected {
  return group === "newOnBase" ? "newOnBase" : "commits";
}

// Whether a group of commits' heading is what's selected.
export function headingSelected(group: CommitGroup, selected: Selected | undefined): boolean {
  return headingSelects(group) === selected;
}

// The hash of the commit selected in the group, if one is.
export function selectedIn(selected: Selected | undefined, group: CommitGroup): string | undefined {
  const narrowed = narrowedOf(selected);

  // Stryker disable next-line ConditionalExpression,StringLiteral: all that's new on the base has no group, so it's never one selected in a group all the same.
  return narrowed !== undefined && narrowed !== "newOnBase" && narrowed.group === group
    ? narrowed.hash
    : undefined;
}

// → in the uncommitted changes' row: selects them, if they aren't, and moves focus into the view of
// what's open in them, once it shows.
function intoUncommitted({ list, focus }: Sidebar): boolean {
  const shown = list.selected === "uncommitted";

  if (!shown) {
    list.onSelect?.("uncommitted");
  }

  focus.toGroup(undefined, shown);

  return true;
}

// What each command does with focus in a row of Commits, and whether it does anything.
const commitCommands: Record<CommandIn<"commit">, (row: CommitKeys & Sidebar) => boolean> = {
  down: moving(1, false),
  up: moving(-1, false),
  groupDown: moving(1, true),
  groupUp: moving(-1, true),
  into: ({ stop, ...sidebar }) => {
    const commit = commitOfStop(stop);
    const { list, focus } = sidebar;

    if (isUncommittedRow(stop)) {
      return intoUncommitted(sidebar);
    }

    if (commit === undefined) {
      return false;
    }

    const shown =
      selectedIn(list.selected, commit.group) === commit.hash &&
      isGroupOpen(list.open, "committed");

    if (!shown) {
      list.onSelect?.(commit);
    }

    focus.toGroup("committed", shown, commitView(commit.hash));

    return true;
  },
  none: ({ stop, list }) => {
    if (commitOfStop(stop) === undefined) {
      return false;
    }

    list.onSelect?.("commits");

    return true;
  },
};

// Does what the command does with focus in a row of Commits, and says whether it did anything: ↓
// and ↑ move focus on through Commits, selecting the uncommitted changes or the commit of each row
// they reach, Alt+↓ and Alt+↑ move it from heading to heading, → moves focus into the diffs of
// what the row selects, selecting it first if it isn't, and Escape in a commit's row selects
// COMMITS's heading.
export function commitKey(
  command: CommandIn<"commit">,
  row: CommitKeys,
  sidebar: Sidebar,
): boolean {
  return commitCommands[command]({ ...row, ...sidebar });
}
