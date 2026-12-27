import { tabFocus } from "../client/tab-focus";
import type { TabFocus } from "../client/tab-focus";
import type { SidebarTab } from "../client/tab-state";

interface Recorded {
  done: unknown[];
  focus: TabFocus;
  show: (tab: SidebarTab | undefined, hidden?: boolean) => () => void;
}

// Where keys moved focus, in order, in the sidebar's tabs.
export function recorded(): Recorded {
  const done: unknown[] = [];

  const focus = tabFocus({
    toFilter: () => {
      done.push("filter");
    },
    toRow: (row) => {
      done.push({ row });
    },
    toDraft: () => {
      done.push("draft");
    },
    toFirst: () => {
      done.push("first hunk");
    },
    abandon: () => {
      done.push("abandon");
    },
  });

  // Has the sidebar show the tab, or none, or hide it, with what moves focus to what's open in it,
  // what moves focus to its button, and what shows it.
  function show(tab: SidebarTab | undefined, hidden = false): () => void {
    return focus.addSidebar({
      tab,
      hidden,
      toOpen: (orLanding) => {
        done.push(`open in ${tab ?? "the sidebar"}${orLanding ? "" : ", if anything is"}`);
      },
      toListed: (key) => {
        done.push(`listed ${key}`);
      },
      toButton: () => {
        done.push("button");
      },
      show: () => {
        done.push("show the sidebar");
      },
    });
  }

  return { done, focus, show };
}
