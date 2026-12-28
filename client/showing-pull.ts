import { isSwapped, ofWorktree } from "./comparison";
import type { Picked } from "./comparison";
import type { Selected, SidebarTab } from "./tab-state";

// What picks what the tab compares, shows one of the sidebar's tabs, and selects something in Commits.
interface Shows {
  onPick: (picked: Picked) => void;
  onTab: (tab: SidebarTab) => void;
  onSelect: (selected: Selected) => void;
}

// What shows the pull request of the branch checked out: its tab in the sidebar, among the others, and its
// overview, over all the branch changes, which COMMITS's heading selects.
interface ShowsPull {
  onSidebarTab: (tab: SidebarTab) => void;
  onOverview: () => void;
}

// Shows them, given what the tab picked. Either has the tab compare the branch checked out again, where the
// two were swapped, and the overview where another head is picked too, as no other has it.
export function showingPull(picked: Picked, { onPick, onTab, onSelect }: Shows): ShowsPull {
  return {
    onSidebarTab: (tab) => {
      if (tab === "pull" && isSwapped(picked)) {
        onPick(ofWorktree(picked));
      }

      onTab(tab);
    },
    onOverview: () => {
      if (picked.head !== "worktree") {
        onPick(ofWorktree(picked));
      }

      onSelect("commits");
    },
  };
}
