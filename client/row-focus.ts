import { added } from "./added";
import type { Focusable } from "./focus-stops";
import { shownFileKey } from "./shown-diffs";
import type { SidebarStop, StopGroup } from "./sidebar-stops";

// A row of the sidebar: a file's, in its group, or in a group of commits, a commit's, by its hash,
// or the one that lists more, or the uncommitted changes'.
interface Row {
  group: StopGroup;
  path: string;
}

// Where keys move focus to in what the sidebar lists of the changes: its filter, headings and rows, as
// they're added until the functions adding them return are called.
export interface RowFocus {
  addRow: (file: Row, row: Focusable) => () => void;
  addHeading: (group: StopGroup, heading: Focusable) => () => void;
  addFilter: (filter: Focusable) => () => void;
  // Whether there's one, as over Files.
  hasFilter: () => boolean;
  // Moves focus to the file's row, or while the sidebar doesn't list it, to its group's heading.
  toRow: (file: Row) => void;
  toHeading: (group: StopGroup) => void;
  // Moves focus to the heading, or the row, if there's one.
  toStop: (stop: SidebarStop | undefined) => void;
  toFilter: () => void;
}

// Has `abandon` give up moving focus anywhere else first, as it moves there.
export function rowFocus(abandon: () => void): RowFocus {
  const rows = new Map<string, Focusable>();
  const headings = new Map<StopGroup, Focusable>();
  const filters = new Set<Focusable>();

  function toHeading(group: StopGroup): void {
    abandon();
    headings.get(group)?.focus();
  }

  // To the file's row, or while the sidebar doesn't list it, as while its group is collapsed or the
  // filter hides it, to its group's heading.
  function toRow(file: Row): void {
    const row = rows.get(shownFileKey(file));

    if (row === undefined) {
      toHeading(file.group);
    } else {
      abandon();
      row.focus();
    }
  }

  return {
    addRow: (file, row) => {
      rows.set(shownFileKey(file), row);

      return () => {
        rows.delete(shownFileKey(file));
      };
    },
    addHeading: (group, heading) => {
      headings.set(group, heading);

      return () => {
        headings.delete(group);
      };
    },
    addFilter: (filter) => added(filters, filter),
    hasFilter: () => filters.size > 0,
    toRow,
    toHeading,
    toStop: (stop) => {
      if (stop?.path !== undefined) {
        toRow({ group: stop.group, path: stop.path });
      } else if (stop !== undefined) {
        toHeading(stop.group);
      }
    },
    toFilter: () => {
      abandon();

      for (const filter of filters) {
        filter.focus();
      }
    },
  };
}
