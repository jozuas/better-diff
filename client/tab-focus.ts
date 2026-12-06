import type { OpenFile } from "./groups";
import type { SidebarStop } from "./sidebar-stops";
import type { SidebarTab } from "./tab-state";

// The sidebar as it shows Files or Commits, or neither while it has no tabs, as it then lists what
// Files does, and what moves focus to what's open in it: in Files, the open file's row or the open
// group's heading, or with nothing open, where focus lands without them, `orLanding`, or nothing,
// and in Commits, the row or heading of what's selected.
interface SidebarShown {
  tab: SidebarTab | undefined;
  toOpen: (orLanding: boolean) => void;
}

// Where in the sidebar focus moves to: what's open in a tab, or in Files with nothing open, where
// focus lands without it, the Files tab itself, or without tabs the filter; what's open, as once the
// panel opens, which without tabs moves it nowhere with nothing open, rather than to the filter,
// where the keys pressed next would be typed; or the filter, in Files.
type SidebarPlace = "open" | "openOnly" | "filter";

// Where focus moves in the sidebar's tab that shows: to a row or a heading, or with none to take it,
// where toFilter moves it.
export interface Landing {
  toStop: (stop: SidebarStop | undefined) => void;
  toFilter: () => void;
}

// Where focus moves in the sidebar's tab that shows, given where `focus` moves it: to a row or a
// heading, as `focus` does, and with none to take it, to the tab itself, as `toTab` moves it, where
// keys act as they do nowhere, rather than to the filter, where the keys pressed next would be
// typed. Without tabs, to the filter, as `focus` does.
export function landingIn(tab: SidebarTab | undefined, focus: Landing, toTab: () => void): Landing {
  return { toStop: focus.toStop, toFilter: tab === undefined ? focus.toFilter : toTab };
}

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
      shown.toOpen(place === "open" || shown.tab !== undefined);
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
