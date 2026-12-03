import type { CommittedFile } from "../shared/comparison";
import { headingSelected, selectedIn } from "./commit-keys";
import { commitSections } from "./commit-lists";
import type { CommitSection } from "./commit-lists";
import { betweenRead, committedOf } from "./committed-files";
import type { Between, Committed, Narrowing } from "./committed-files";
import type { Comparison } from "./comparison";
import { listedGroups, placeholder, sidebarGroups, worktreeGroups } from "./groups";
import type { Changes, CommitGroup, GroupName, Open, SidebarGroup, WorktreeGroup } from "./groups";
import type { SidebarTargets } from "./panel-keys";
import { groupsShown, hasTabs, selectedOf, uncommittedCount } from "./selecting";
import type { Uncommitted } from "./selecting";
import type { Selected, SidebarTab } from "./tab-state";

// The uncommitted changes of a head other than the worktree.
const noChanges: Pick<Changes, WorktreeGroup> = { modified: [], untracked: [], staged: [] };

// The files each group lists, of those the sidebar has: the worktree's, and the committed ones.
function listingOf(
  changes: Changes,
  names: readonly GroupName[],
  committed: readonly CommittedFile[],
): Changes {
  return {
    modified: names.includes("modified") ? changes.modified : [],
    untracked: names.includes("untracked") ? changes.untracked : [],
    staged: names.includes("staged") ? changes.staged : [],
    committed: names.includes("committed") ? committed.map(({ path }) => path) : [],
  };
}

// What the sidebar lists, and the view shows, of a comparison, all as read together, so that the
// files listed are those of the commits the comparison is between.
export interface Compared {
  // None where the comparison can't be read, which leaves the worktree's groups.
  comparison: Comparison | undefined;
  // What's selected in Commits, which Files lists: the uncommitted changes, where nothing else can
  // be.
  selected: Selected;
  // The groups of files the sidebar has, and the files each lists.
  names: readonly GroupName[];
  listing: Changes;
  // The worktree's uncommitted changes, whatever Files lists.
  uncommitted: Uncommitted;
  sections: readonly CommitSection[];
  committed: Committed | undefined;
}

// What's read of what a tab compares, each once it is: the worktree's changes, the comparison,
// which may not be read, what narrows the committed files, and those files. And what the tab keeps
// selected in Commits, until it starts with something.
export interface Reads {
  changes: Uncommitted | undefined;
  comparison: { isPending: boolean; data: Comparison | undefined };
  narrowing: Narrowing | undefined;
  files: { isPending: boolean; data: readonly CommittedFile[] | undefined };
  selected: Selected | undefined;
}

// The worktree's uncommitted changes, of those listed.
function uncommittedOf({ modified, untracked, staged, head }: Uncommitted): Uncommitted {
  return { modified, untracked, staged, head };
}

// What the tab compares, once it's all read: where the comparison can't be read, the worktree's
// changes still show, and where the committed files can't be, none do.
export function comparedOf({
  changes,
  comparison,
  narrowing,
  files,
  selected,
}: Reads): Compared | undefined {
  if (changes === undefined || comparison.isPending) {
    return undefined;
  }

  if (comparison.data === undefined) {
    return {
      comparison: undefined,
      selected: "uncommitted",
      names: worktreeGroups,
      listing: {
        modified: changes.modified,
        untracked: changes.untracked,
        staged: changes.staged,
        committed: [],
      },
      uncommitted: uncommittedOf(changes),
      sections: [],
      committed: undefined,
    };
  }

  if (narrowing === undefined || files.isPending) {
    return undefined;
  }

  const shown = selectedOf(selected, comparison.data, changes);
  const names = groupsShown(shown);
  const committed = committedOf(comparison.data, narrowing, files.data ?? []);

  return {
    comparison: comparison.data,
    selected: shown,
    names,
    listing: listingOf(changes, names, committed.files),
    uncommitted: uncommittedOf(changes),
    sections: commitSections(comparison.data),
    committed,
  };
}

// The sidebar's groups of files, of what the tab compares, under the filter: those with files, and
// the one whose view is open. None until it's read.
export function groupsOf(
  compared: Compared | undefined,
  filter: string,
  open?: Open,
): SidebarGroup[] {
  return compared === undefined
    ? []
    : sidebarGroups(
        compared.listing,
        filter,
        listedGroups(compared.listing, compared.names, open),
        compared.committed?.title,
      );
}

// What the sidebar has above its filter: the bar that names what's compared, why the comparison
// can't be read, or nothing, until it's read.
export type BarShown =
  | { kind: "bar"; comparison: Comparison }
  | { kind: "failed"; message: string }
  | { kind: "none" };

export function barShown(
  compared: Compared | undefined,
  error: { message: string } | null,
): BarShown {
  if (compared?.comparison !== undefined) {
    return { kind: "bar", comparison: compared.comparison };
  }

  return error === null ? { kind: "none" } : { kind: "failed", message: error.message };
}

// The groups of commits of what the tab compares: those with commits, and one without while its
// heading is selected, as a group of files is listed while its view is open. None until it's read.
export function sectionsOf(compared: Compared | undefined): readonly CommitSection[] {
  return compared === undefined
    ? []
    : compared.sections.filter(
        ({ group, empty }) => !empty || headingSelected(group, compared.selected),
      );
}

// The commit selected in the group of commits, by its hash, where the group lists it, as read: none
// while it's read, or once its group no longer lists it.
export function selectedListedIn(
  compared: Compared | undefined,
  group: CommitGroup,
): string | undefined {
  const hash = selectedIn(compared?.selected, group);

  return compared?.committed?.commit?.hash === hash ? hash : undefined;
}

// Whether what the tab compares has a head other than the worktree, which has no uncommitted
// changes, once the comparison is read.
function otherHead(compared: Compared): boolean {
  return compared.comparison !== undefined && compared.comparison.head !== null;
}

// The files each group can list, of what the tab compares, whatever's selected: the uncommitted
// ones, while the head is the worktree, and the committed ones, as read, where the comparison can
// be.
export function listable(compared: Compared): Changes {
  const { modified, untracked, staged } = otherHead(compared) ? noChanges : compared.uncommitted;

  return {
    modified,
    untracked,
    staged,
    committed: compared.committed?.files.map(({ path }) => path) ?? [],
  };
}

// What shows in place of a diff while no file is open: nothing until the changes are listed, then
// that there are none, uncommitted or committed, or none uncommitted, but for a head other than the
// worktree, which has none, or else to open a file.
export function placeholderOf(compared?: Compared): string {
  return compared === undefined ? "" : placeholder(listable(compared), !otherHead(compared));
}

// Whether what the tab compares takes comments: unless its head is another than the worktree, which
// no agent in the workspace is at work on.
function takesComments(compared: Compared | undefined): boolean {
  return compared === undefined || !otherHead(compared);
}

// The files a comment pressed in the review opens one of, of what the tab compares, once the
// uncommitted changes are listed: those the worktree's groups list, and as COMMITTED FILES, the
// branch's, given. None while the head is another than the worktree.
export function reviewOpens(
  compared: Compared | undefined,
  changes: Pick<Changes, WorktreeGroup> | undefined,
  branch: readonly string[],
): Readonly<Record<GroupName, readonly string[]>> | undefined {
  return takesComments(compared) && changes !== undefined
    ? {
        modified: changes.modified,
        untracked: changes.untracked,
        staged: changes.staged,
        committed: branch,
      }
    : undefined;
}

const noPending: ReadonlyMap<string, number> = new Map();

// The comments pending on each of the files the sidebar lists, of those counted, by path, of what
// the tab compares: none while the head is another than the worktree.
export function pendingShown(
  compared: Compared | undefined,
  pending: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  return takesComments(compared) ? pending : noPending;
}

// What the diffs of the branch's committed files go between, of what the tab compares, as a comment
// pressed in the review opens one of them where the uncommitted changes haven't its file: from where
// the comparison starts to HEAD, while it takes comments. None where the comparison starts nowhere.
export function branchBetween(compared: Compared | undefined): Between | undefined {
  return takesComments(compared) ? betweenRead(compared?.comparison, { kind: "all" }) : undefined;
}

// What keys show the sidebar's tabs with, of what the tab compares: either tab, while the sidebar
// has them, which `onTab` shows, and without them, Files only, as it then lists what Files does.
export function tabTargets(
  compared: Compared | undefined,
  onTab: (tab: SidebarTab) => void,
): SidebarTargets {
  return {
    show: (tab) => {
      const tabbed = hasTabs(compared?.comparison);

      if (tabbed) {
        onTab(tab);
      }

      return tabbed || tab === "files";
    },
  };
}

// The files each group lists, of what the tab compares, once it's read.
export function listingIn(compared: Compared | undefined): Changes | undefined {
  return compared?.listing;
}

// The comparison, of what the tab compares, once it's read, where it can be.
export function comparisonIn(compared: Compared | undefined): Comparison | undefined {
  return compared?.comparison;
}

// The committed files, of what the tab compares, once it's read, where the comparison can be.
export function committedIn(compared: Compared | undefined): Committed | undefined {
  return compared?.committed;
}

// Which of the sidebar's tabs shows, of the one the tab keeps showing, while it has them.
export function tabShown(compared: Compared | undefined, tab: SidebarTab): SidebarTab | undefined {
  return hasTabs(compared?.comparison) ? tab : undefined;
}

// How many files the uncommitted changes change, while Commits has their row: while the head is
// the worktree.
export function uncommittedListed(compared: Compared | undefined): number | undefined {
  return compared?.comparison?.head === null ? uncommittedCount(compared.uncommitted) : undefined;
}
