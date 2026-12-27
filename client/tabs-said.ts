import type { PullRequest } from "../shared/pull-request";
import type { PullRead, PullThreads } from "./pull-context";
import { pullTitle } from "./pull-said";
import type { SidebarTab } from "./tab-state";
import { turnsOf, turnsOn } from "./whose-turn";
import type { Turns } from "./whose-turn";

// The branch's pull request, as the sidebar's tab for it has it: its number, and how many of its
// threads wait for the viewer.
export interface PullCounted {
  number: number;
  waiting: number;
}

export function pullCounted(
  {
    pullRequest,
    read,
  }: Pick<PullRead, "read"> & {
    pullRequest: Pick<PullRequest, "number"> | undefined;
  },
  notes: Turns["notes"],
  threads?: Pick<PullThreads, "listed">,
): PullCounted | undefined {
  return pullRequest === undefined
    ? undefined
    : {
        number: pullRequest.number,
        waiting: turnsOn(threads?.listed ?? [], read && turnsOf(read, notes)).waiting,
      };
}

// What one of the sidebar's tabs shows, and says to who can't see that.
export interface TabSaid {
  tab: SidebarTab;
  name: string;
  // Whether a dot follows its name, and the number that does, if any.
  dot: boolean;
  count: string | undefined;
  // What it's called, with what the dot and the number tell.
  label: string;
  // What it tells once the pointer rests on it, but for its key, where its name doesn't say it all.
  told: string | undefined;
}

// How many there are, in no more room than two figures and a sign take, and nothing for none.
function countSaid(count: number): string | undefined {
  if (count === 0) {
    return undefined;
  }

  return count < 100 ? String(count) : "99+";
}

// The pull request's tab is named by its number, for all three to have room, and called what that's
// short for.
function pullSaid({ number, waiting }: PullCounted): TabSaid {
  const title = pullTitle({ number });
  const label = waiting === 0 ? title : `${title}, ${waiting} waiting for you`;

  return {
    tab: "pull",
    name: `#${number}`,
    dot: false,
    count: countSaid(waiting),
    label,
    told: label,
  };
}

// The sidebar's tabs, in their order, given the one that shows, the pull request's while the branch has
// one. Commits has a dot after its name while another shows and there are uncommitted changes Files
// doesn't list, which Commits has the row of. Not while Commits shows itself, as the row is there to
// see.
export function tabsSaid(shown: SidebarTab, unlisted: boolean, pull?: PullCounted): TabSaid[] {
  const dot = unlisted && shown !== "commits";

  const tabs: TabSaid[] = [
    {
      tab: "commits",
      name: "Commits",
      dot,
      count: undefined,
      label: dot ? "Commits, uncommitted changes" : "Commits",
      told: dot ? "Uncommitted changes" : undefined,
    },
    {
      tab: "files",
      name: "Files",
      dot: false,
      count: undefined,
      label: "Files",
      told: undefined,
    },
  ];

  return pull === undefined ? tabs : [...tabs, pullSaid(pull)];
}

// What shows under the sidebar's tab once the pointer rests on it: the key that shows it, if it has
// one, and what else it tells. Nothing under the tab that shows, where the pointer rests once a press
// has shown it, so its key doesn't cover what it lists, as the base's name in Commits.
export function tabTip(
  shortcut: string | undefined,
  told: string | undefined,
  shown: boolean,
): string | undefined {
  const tips = [shortcut, told].filter((each) => each !== undefined);

  return shown || tips.length === 0 ? undefined : tips.join(" \u00B7 ");
}
