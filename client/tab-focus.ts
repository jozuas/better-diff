import type { ListedKey } from "./focus-into";
import type { OpenFile } from "./groups";
import type { SidebarStop } from "./sidebar-stops";
import type { SidebarTab } from "./tab-state";

// The sidebar as it shows one of its tabs, or none while it has none, as it then lists what
// Files does, and whether it's hidden, with what moves focus to what's open in it: in Files, the
// open file's row or the open group's heading, or with nothing open, where focus lands without
// them, `orLanding`, or nothing, in Commits, the row or heading of what's selected, and in the pull
// request's, where focus last was; what moves focus to a thread in that, or a reply to one, by its key;
// what moves focus to its button, which shows while it's hidden; and what shows it while it's hidden.
interface SidebarShown {
  tab: SidebarTab | undefined;
  hidden: boolean;
  toOpen: (orLanding: boolean) => void;
  toListed: (key: ListedKey) => void;
  toButton: () => void;
  show: () => void;
}

// Where in the sidebar focus moves to: what's open in a tab, or in Files with nothing open, where
// focus lands without it, the Files tab itself, or without tabs the filter, as an arrow pressed
// where keys act on nothing moves it, `open`, or as once what focus was on is gone, `fallback`;
// what's open, as once the panel opens, which without tabs moves it nowhere with nothing open,
// rather than to the filter, where the keys pressed next would be typed; the filter, in Files; or the
// box of what's being written, in the pull request's.
type SidebarPlace = "open" | "fallback" | "openOnly" | "filter" | "draft";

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
  // once it does: or without a tab, in the one that shows. While the sidebar is hidden, focus asked
  // for in a tab moves there once it shows, and focus asked for in whichever shows moves on its
  // own to the sidebar's button instead, or for an arrow, `open`, into the diff.
  toSidebar: (place: SidebarPlace, tab?: SidebarTab) => void;
  // Moves focus back to the sidebar from a bar of the file's: in Files to the file's row, as toRow
  // does, in Commits to what's selected, and in the pull request's to where it last was, showing the
  // sidebar first while it's hidden. From what's over the files, of none, to what's open in each.
  toSidebarFrom: (file?: OpenFile) => void;
  // Moves focus from a thread in the diff to its row in the sidebar, or to that of a reply just written
  // to it, by its key, showing the sidebar first while it's hidden, and says whether it has the tab that
  // lists it showing.
  toListed: (key: ListedKey) => boolean;
}

// Whether focus asked for in the tab, or without one in whichever shows, moves into the sidebar as
// it shows: while it isn't hidden, and shows the tab, or has no tabs.
function entersIn(tab: SidebarTab | undefined, shown: SidebarShown): boolean {
  return !shown.hidden && (tab === undefined || shown.tab === undefined || shown.tab === tab);
}

// Where keys move focus to in the sidebar's tabs, with what moves it to the filter, to a file's
// row, to the box of what's being written, once that shows, and to the diff's first hunk, and what
// gives up moving it to what keys opened in the diff.
export function tabFocus({
  toFilter,
  toRow,
  toDraft,
  toFirst,
  abandon,
}: {
  toFilter: () => void;
  toRow: (file: OpenFile) => void;
  toDraft: () => void;
  toFirst: () => void;
  abandon: () => void;
}): TabFocus {
  let sidebar: SidebarShown | undefined;
  // What moves focus into the tab given, or whichever shows, once the sidebar shows it.
  let pending: { tab: SidebarTab | undefined; enter: (shown: SidebarShown) => void } | undefined;

  // Moves focus to the place in the sidebar as it shows.
  function into(place: SidebarPlace): (shown: SidebarShown) => void {
    return (shown) => {
      if (place === "filter") {
        toFilter();
      } else if (place === "draft") {
        toDraft();
      } else {
        shown.toOpen(place !== "openOnly" || shown.tab !== undefined);
      }
    };
  }

  // Moves focus back from a bar of the file's, or from what's over the files, to the sidebar as it
  // shows.
  function back(file: OpenFile | undefined): (shown: SidebarShown) => void {
    return (shown) => {
      if (file === undefined || shown.tab === "commits" || shown.tab === "pull") {
        abandon();
        shown.toOpen(true);
      } else {
        toRow(file);
      }
    };
  }

  // Moves focus to the sidebar as it's shown, at once, or while it's hidden, once it shows.
  function showing(shown: SidebarShown, enter: (shown: SidebarShown) => void): void {
    if (shown.hidden) {
      pending = { tab: undefined, enter };
      shown.show();
    } else {
      enter(shown);
    }
  }

  return {
    addSidebar: (shown) => {
      const waiting = pending;

      sidebar = shown;

      if (waiting !== undefined && entersIn(waiting.tab, shown)) {
        pending = undefined;
        waiting.enter(shown);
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

      pending = undefined;

      if (entersIn(tab, sidebar)) {
        into(place)(sidebar);
      } else if (tab !== undefined) {
        pending = { tab, enter: into(place) };
      } else if (place === "open") {
        toFirst();
      } else {
        sidebar.toButton();
      }
    },
    toSidebarFrom: (file) => {
      if (sidebar !== undefined) {
        showing(sidebar, back(file));
      } else if (file !== undefined) {
        toRow(file);
      }
    },
    toListed: (key) => {
      if (sidebar?.tab !== "pull") {
        return false;
      }

      showing(sidebar, (shown) => {
        abandon();
        shown.toListed(key);
      });

      return true;
    },
  };
}
