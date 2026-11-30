import type { OpenFile } from "./groups";
import type { SidebarTab } from "./tab-state";

// The sidebar as it shows Files or Commits, or neither while it has no tabs, as it then lists what
// Files does, and what moves focus to what's open in it: in Files, the open file's row or the open
// group's heading, or with nothing open, the filter, `orFilter`, or nothing, and in Commits, the
// row or heading of what's selected.
interface SidebarShown {
  tab: SidebarTab | undefined;
  toOpen: (orFilter: boolean) => void;
}

// Where in the sidebar focus moves to: what's open in a tab, or in Files with nothing open, the
// filter; only what's open, if anything is, as once the panel opens; or the filter, in Files.
type SidebarPlace = "open" | "openOnly" | "filter";

// Where keys move focus to in the sidebar's tabs.
export interface TabFocus {
  // Has the sidebar show a tab, until the function returned is called.
  addSidebar: (sidebar: SidebarShown) => () => void;
  // Moves focus into the sidebar, to the place in the tab given, at once while it shows, or else
  // once it does: or without a tab, in the one that shows.
  toSidebar: (place: SidebarPlace, tab?: SidebarTab) => void;
  // Moves focus back to the sidebar from a bar of the file's: in Files to the file's row, as toRow
  // does, and in Commits to what's selected.
  toSidebarFrom: (file: OpenFile) => void;
}

// Where keys move focus to in the sidebar's tabs, with what moves it to the filter and to a file's
// row, and what gives up moving it to what keys opened in the diff.
export function tabFocus({
  toFilter,
  toRow,
  abandon,
}: {
  toFilter: () => void;
  toRow: (file: OpenFile) => void;
  abandon: () => void;
}): TabFocus {
  let sidebar: SidebarShown | undefined;
  // The place in a tab focus moves to once the tab shows.
  let pending: { place: SidebarPlace; tab: SidebarTab } | undefined;

  function enter(place: SidebarPlace, shown: SidebarShown): void {
    pending = undefined;

    if (place === "filter") {
      toFilter();
    } else {
      shown.toOpen(place === "open");
    }
  }

  return {
    addSidebar: (shown) => {
      const waiting = pending;

      sidebar = shown;

      if (waiting !== undefined && waiting.tab === shown.tab) {
        enter(waiting.place, shown);
      }

      return () => {
        if (sidebar === shown) {
          sidebar = undefined;
        }
      };
    },
    toSidebar: (place, tab) => {
      abandon();

      if (sidebar === undefined) {
        return;
      }

      if (tab === undefined || sidebar.tab === undefined || sidebar.tab === tab) {
        enter(place, sidebar);
      } else {
        pending = { place, tab };
      }
    },
    toSidebarFrom: (file) => {
      if (sidebar?.tab === "commits") {
        abandon();
        sidebar.toOpen(true);
      } else {
        toRow(file);
      }
    },
  };
}
