import type { CommittedFile } from "../shared/comparison";
import { sectionOpen } from "./commit-keys";
import { commitSections } from "./commit-lists";
import type { CommitSection } from "./commit-lists";
import { committedOf } from "./committed-files";
import type { Committed, Narrowing } from "./committed-files";
import { shownGroups } from "./comparison";
import type { Comparison } from "./comparison";
import { listedGroups, sidebarGroups, worktreeGroups } from "./groups";
import type { Changes, GroupName, Open, SidebarGroup } from "./groups";
import type { Narrowed } from "./tab-state";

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
  // The groups of files the sidebar has, and the files each lists.
  names: readonly GroupName[];
  listing: Changes;
  sections: readonly CommitSection[];
  committed: Committed | undefined;
}

// What's read of what a tab compares, each once it is: the worktree's changes, the comparison,
// which may not be read, what narrows the committed files, and those files.
export interface Reads {
  changes: Changes | undefined;
  comparison: { isPending: boolean; data: Comparison | undefined };
  narrowing: Narrowing | undefined;
  files: { isPending: boolean; data: readonly CommittedFile[] | undefined };
}

// What the tab compares, once it's all read: where the comparison can't be read, the worktree's
// changes still show, and where the committed files can't be, none do.
export function comparedOf({ changes, comparison, narrowing, files }: Reads): Compared | undefined {
  if (changes === undefined || comparison.isPending) {
    return undefined;
  }

  if (comparison.data === undefined) {
    return {
      comparison: undefined,
      names: worktreeGroups,
      listing: {
        modified: changes.modified,
        untracked: changes.untracked,
        staged: changes.staged,
        committed: [],
      },
      sections: [],
      committed: undefined,
    };
  }

  if (narrowing === undefined || files.isPending) {
    return undefined;
  }

  const names = shownGroups(comparison.data);
  const committed = committedOf(comparison.data, narrowing, files.data ?? []);

  return {
    comparison: comparison.data,
    names,
    listing: listingOf(changes, names, committed.files),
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
// view is open, as a group of files is listed. None until it's read.
export function sectionsOf(
  compared: Compared | undefined,
  narrowed?: Narrowed,
  open?: Open,
): readonly CommitSection[] {
  return compared === undefined
    ? []
    : compared.sections.filter(({ group, empty }) => !empty || sectionOpen(group, narrowed, open));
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
