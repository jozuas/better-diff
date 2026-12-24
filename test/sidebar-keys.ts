import { rowActions } from "../client/actions";
import { commitKey, headingSelects } from "../client/commit-keys";
import type { GroupRows } from "../client/commit-range";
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
import { commitStops, fileStops, moreCommits } from "../client/sidebar-stops";
import type { ListedCommits, SidebarStop, StopGroup } from "../client/sidebar-stops";
import type { Selected } from "../client/tab-state";
import { commitOf } from "./compared";

export function onRun(): void {}

// The commands a file's row, a commit's and a heading all hear.
export type StopCommand = CommandIn<"row"> & CommandIn<"heading"> & CommandIn<"commit">;

// Whether a heading's group is expanded, and open.
interface HeadingState {
  expanded?: boolean;
  opened?: boolean;
}

// The rows of a group of commits, each following the one after it, but for the row that lists more.
function rowsOf({ group, rows }: ListedCommits): GroupRows {
  const hashes = rows.filter((row) => row !== moreCommits);

  return {
    section: { group },
    commits: hashes.map((hash, index) =>
      commitOf({ hash, follows: hashes.slice(index + 1, index + 2) }),
    ),
  };
}

// What a sidebar has besides its groups of files: the groups of commits it lists, with their
// commits' rows, each following the one after it unless said otherwise, whether Commits has the
// uncommitted changes' row and that of the changes since the last review, the sections collapsed,
// what's selected in Commits, and whether it selects anything there at all.
interface Commits {
  commits?: readonly ListedCommits[];
  sections?: readonly GroupRows[];
  uncommitted?: boolean;
  sinceReview?: boolean;
  collapsed?: readonly SectionName[];
  selected?: Selected | undefined;
  selects?: boolean;
}

interface RecordedSidebar {
  // What keys did, in order.
  done: unknown[];
  sidebar: Sidebar;
  // What keys in the file's row act with, with focus on the row itself, and of a file that can be
  // marked as reviewed, unless said otherwise.
  row: (file: OpenFile, own?: boolean, markable?: boolean) => RowKeys;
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
// into a file opens it. With groups of commits, or the uncommitted changes' row, it shows Commits
// instead of Files, and selects in it, unless it's said not to.
export function sidebarOf(
  groups: SidebarGroup[],
  open?: Open,
  repeat = false,
  {
    commits = [],
    sections = commits.map(rowsOf),
    uncommitted = false,
    sinceReview = false,
    collapsed = [],
    selected,
    selects = true,
  }: Commits = {},
): RecordedSidebar {
  const done: unknown[] = [];

  // Selecting in Commits, unless it's said not to.
  const selecting: Pick<Sidebar["list"], "onSelect" | "onPassSelected"> = selects
    ? {
        onSelect: (next) => {
          done.push({ select: next });
        },
        onPassSelected: (passed) => {
          done.push({ passSelected: passed });
        },
      }
    : {};

  const sidebar: Sidebar = {
    list: {
      groups,
      sections,
      stops:
        commits.length > 0 || uncommitted
          ? commitStops({ uncommitted, sinceReview }, commits, collapsed)
          : fileStops(groups, collapsed),
      open,
      onOpen: (opened) => {
        done.push({ open: opened });
      },
      onPass: (passed) => {
        done.push({ pass: passed });
      },
      onReviewed: (group, paths) => {
        done.push({ reviewed: { group, paths } });
      },
      selected,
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
      toGroup: (group, shows) => {
        done.push(shows === undefined ? { into: group } : { into: group, shows });
      },
    },
    controls: {
      press: (button) => {
        done.push({ press: button });
      },
    },
    repeat,
  };

  function row(file: OpenFile, own = true, markable = true): RowKeys {
    return {
      stop: file,
      bar: rowBar(rowActions(open, file), onRun),
      own,
      markable,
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
    return {
      ...heading("committed", { expanded, opened }),
      stop: { group },
      bar: undefined,
      selects: headingSelects(group),
    };
  }

  function headingOf(section: StopGroup): HeadingKeys {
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
