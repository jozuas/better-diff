import { rowActions } from "../client/actions";
import { commitKey } from "../client/commit-keys";
import { fileGroups } from "../client/groups";
import type {
  CommitGroup,
  GroupName,
  Open,
  OpenFile,
  SectionName,
  SidebarGroup,
} from "../client/groups";
import type { CommandIn } from "../client/keymap";
import { groupBar, headingKey, rowBar, rowKey } from "../client/sidebar-keys";
import type { HeadingKeys, RowKeys, Sidebar } from "../client/sidebar-keys";
import { sidebarStops } from "../client/sidebar-stops";
import type { ListedCommits, SidebarStop } from "../client/sidebar-stops";
import type { Narrowed } from "../client/tab-state";

export function onRun(): void {}

// The commands a file's row, a commit's and a heading all hear.
export type StopCommand = CommandIn<"row"> & CommandIn<"heading"> & CommandIn<"commit">;

// Whether a heading's group is expanded, and open.
interface HeadingState {
  expanded?: boolean;
  opened?: boolean;
}

// What a sidebar has besides its groups of files: the groups of commits it lists, the sections
// collapsed, what narrows the committed files, and whether it selects commits at all.
interface Commits {
  commits?: readonly ListedCommits[];
  collapsed?: readonly SectionName[];
  narrowed?: Narrowed | undefined;
  selects?: boolean;
}

interface RecordedSidebar {
  // What keys did, in order.
  done: unknown[];
  sidebar: Sidebar;
  // What keys in the file's row act with, with focus on the row itself unless said otherwise.
  row: (file: OpenFile, own?: boolean) => RowKeys;
  // What keys in the group's heading act with, expanded unless said otherwise, of a group not open.
  heading: (group: GroupName, state?: HeadingState) => HeadingKeys;
  // What keys in the heading of the group of commits act with, which shows the committed files and
  // has no actions.
  commitHeading: (group: CommitGroup, state?: HeadingState) => HeadingKeys;
  // Gives the command in the stop's row, a file's or a commit's, or in its heading.
  key: (stop: SidebarStop, command: StopCommand) => boolean;
}

// A sidebar listing the groups, with what's open, and what keys did to it, in order, as they're
// pressed or held down. Its rows have their actions, and its headings their groups'. Moving focus
// into a file opens it. With groups of commits, it lists them after the groups of files, and
// selects their commits, unless it's said not to.
export function sidebarOf(
  groups: SidebarGroup[],
  open?: Open,
  repeat = false,
  { commits = [], collapsed = [], narrowed, selects = true }: Commits = {},
): RecordedSidebar {
  const done: unknown[] = [];

  // Selecting commits, unless it's said not to.
  const selecting: Pick<Sidebar["list"], "onNarrow" | "onPassCommit"> = selects
    ? {
        onNarrow: (next) => {
          done.push({ narrow: next });
        },
        onPassCommit: (passed) => {
          done.push({ passCommit: passed });
        },
      }
    : {};

  const sidebar: Sidebar = {
    list: {
      groups,
      stops: sidebarStops(groups, collapsed, commits),
      open,
      onOpen: (opened) => {
        done.push({ open: opened });
      },
      onPass: (passed) => {
        done.push({ pass: passed });
      },
      narrowed,
      ...selecting,
    },
    focus: {
      toRow: (file) => {
        done.push({ row: file });
      },
      toStop: (stop) => {
        done.push({ stop });
      },
      toFilter: () => {
        done.push("filter");
      },
      toFile: (file, openFile) => {
        done.push({ file });
        openFile();
      },
      toGroup: (group, groupOpen) => {
        done.push({ into: group, open: groupOpen });
      },
    },
    controls: {
      press: (button) => {
        done.push({ press: button });
      },
    },
    repeat,
  };

  function row(file: OpenFile, own = true): RowKeys {
    return {
      stop: file,
      bar: rowBar(rowActions(open, file), onRun),
      own,
      onMenu: () => {
        done.push("menu");
      },
    };
  }

  function heading(group: GroupName, { expanded = true, opened = false } = {}): HeadingKeys {
    return {
      stop: { group },
      shows: group,
      bar: groupBar(group, groups.find(({ name }) => name === group)?.files, onRun),
      expanded,
      open: opened,
      onToggle: () => {
        done.push({ toggle: group });
      },
      onOpen: () => {
        done.push({ open: { group } });
      },
    };
  }

  function commitHeading(
    group: CommitGroup,
    { expanded = true, opened = false } = {},
  ): HeadingKeys {
    return { ...heading("committed", { expanded, opened }), stop: { group }, bar: undefined };
  }

  function headingOf(section: SectionName): HeadingKeys {
    const group = fileGroups.find((name) => name === section);

    return group === undefined
      ? commitHeading(section === "newOnBase" ? section : "commits")
      : heading(group);
  }

  function key(stop: SidebarStop, command: StopCommand): boolean {
    const group = fileGroups.find((name) => name === stop.group);

    if (stop.path === undefined) {
      return headingKey(command, headingOf(stop.group), sidebar);
    }

    return group === undefined
      ? commitKey(command, { stop }, sidebar)
      : rowKey(command, row({ group, path: stop.path }), sidebar);
  }

  return { done, sidebar, row, heading, commitHeading, key };
}
