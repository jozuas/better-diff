import type { CommittedFile } from "../shared/comparison";
import { headingSelected } from "./commit-keys";
import { commitSections } from "./commit-lists";
import type { CommitSection } from "./commit-lists";
import { committedOf } from "./committed-files";
import type { Committed, Narrowing } from "./committed-files";
import type { Comparison } from "./comparison";
import {
  firstFile,
  listedGroups,
  placeholder,
  reopened,
  sidebarGroups,
  worktreeGroups,
} from "./groups";
import type { Changes, GroupName, Hidden, Open, OpenFile, SidebarGroup } from "./groups";
import {
  committedAway,
  groupsShown,
  hasTabs,
  seenAgain,
  seenOf,
  selectedOf,
  uncommittedCount,
} from "./selecting";
import type { Seen, Uncommitted } from "./selecting";
import type { Selected, SidebarTab } from "./tab-state";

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

// The paths of the committed files, as read, whatever Files lists: none where the comparison can't
// be read.
function committedPaths(compared: Compared): string[] {
  return compared.committed?.files.map(({ path }) => path) ?? [];
}

// What shows in place of a diff while no file is open: nothing until the changes are listed, then
// that there are none, uncommitted or committed, or none uncommitted, or else to open a file.
export function placeholderOf(compared?: Compared): string {
  return compared === undefined
    ? ""
    : placeholder({ ...compared.uncommitted, committed: committedPaths(compared) });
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

// What opens once the uncommitted changes are selected again: what was open in them, as far as they
// still list it, or else the first file they list, with what the sidebar hides hidden.
export function uncommittedOpen(
  compared: Compared | undefined,
  hidden: Hidden,
  was?: Open,
): Open | undefined {
  return compared === undefined
    ? undefined
    : reopened(was, { ...compared.uncommitted, committed: [] }, hidden);
}

// The first of the committed files the sidebar would list, with what it hides hidden.
export function firstCommitted(
  compared: Compared | undefined,
  hidden: Hidden,
): OpenFile | undefined {
  return compared === undefined
    ? undefined
    : firstFile({ ...compared.uncommitted, committed: committedPaths(compared) }, hidden, [
        "committed",
      ]);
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

// What's selected in Commits, of what the tab keeps selected, once what it compares is read, as
// selecting it shows at once, while its committed files are read.
export function selectionOf(compared?: Compared, kept?: Selected): Selected | undefined {
  return compared === undefined
    ? kept
    : selectedOf(kept, compared.comparison, compared.uncommitted);
}

// What the tab is to keep selected in place of what it keeps, if anything: what's selected, once
// it's something else, as once a tab starts with something, or picks a head without uncommitted
// changes. Nothing where the comparison can't be read, so the tab keeps what it had for once it
// can.
export function selectionToKeep(
  compared: Compared | undefined,
  kept: Selected | undefined,
): Selected | undefined {
  if (compared === undefined) {
    return undefined;
  }

  const selected = selectedOf(kept, compared.comparison, compared.uncommitted);

  return selected !== kept && (kept === undefined || compared.comparison !== undefined)
    ? selected
    : undefined;
}

// The worktree as seen now, once it's seen otherwise than before.
export function seenAnew(compared?: Compared, before?: Seen): Seen | undefined {
  const seen =
    compared === undefined ? undefined : seenOf(compared.uncommitted, compared.comparison);

  return seen === undefined || seenAgain(seen, before) ? undefined : seen;
}

// Whether COMMITS's heading is to be selected in place of the uncommitted changes, as the worktree
// is seen anew: they were selected, HEAD moved and left nothing uncommitted where something was,
// and the branch has commits, so the work shows committed where it showed uncommitted.
export function committedSince(
  compared: Compared | undefined,
  { before, seen }: { before: Seen | undefined; seen: Seen },
  selected: Selected | undefined,
): boolean {
  return (
    selected === "uncommitted" &&
    committedAway(before, seen) &&
    (compared?.comparison?.ahead ?? 0) > 0
  );
}
