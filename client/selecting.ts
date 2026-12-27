import type { PullApart } from "../shared/pull-apart";
import { headOf } from "./comparison";
import type { Comparison } from "./comparison";
import { worktreeGroups } from "./groups";
import type { Changes, GroupName, WorktreeGroup } from "./groups";
import { isBehind } from "./pull-apart";
import { lastCalled } from "./review-starts";
import type { ReviewMade } from "./review-starts";
import type { Narrowed, RangeIn, Selected, SelectedIn } from "./tab-state";

// The worktree's uncommitted changes, as listed, with the commit HEAD was at then, if it had one.
export type Uncommitted = Pick<Changes, WorktreeGroup> & { head: string | null };

// How many files the uncommitted changes change, each counted once, though a partly staged file is
// in two of the worktree's groups.
export function uncommittedCount(
  changes: Readonly<Record<WorktreeGroup, readonly string[]>>,
): number {
  return new Set(worktreeGroups.flatMap((group) => changes[group])).size;
}

// What a row of changes says.
export interface ChangesText {
  label: string;
  // How many files they change, at its end, if any.
  files: string | undefined;
  // Under it, the commits they may be in that aren't here, where none are here.
  missing?: string;
}

// The same, as it's called.
export function changesLabel({ label, missing }: ChangesText): string {
  return missing === undefined ? label : `${label}, ${missing}`;
}

// How many files changes change, as their row says at its end.
function filesCount(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}

// What the row of the uncommitted changes says: that they're there, with how many files they
// change at its end, or that there are none.
export function uncommittedText(count: number): ChangesText {
  return count === 0
    ? { label: "No uncommitted changes", files: undefined }
    : { label: "Uncommitted changes", files: filesCount(count) };
}

// What the row of the changes since the last review says, as that of the uncommitted changes does, or
// since threads were last sent to an agent, where they were after it. Where nothing here has changed,
// but commits are missing, it says which, rather than that there are no changes.
export function sinceReviewText(
  count: number,
  how: ReviewMade["how"] | undefined,
  missing: string | undefined,
): ChangesText {
  const since = `since ${lastCalled(how)}`;

  if (count > 0) {
    return { label: `Changes ${since}`, files: filesCount(count) };
  }

  return missing === undefined
    ? { label: `No changes ${since}`, files: undefined }
    : { label: `Changes ${since}`, files: undefined, missing };
}

// What the pull request says of what's changed since the viewer's last review of it on GitHub, where what's
// changed since goes from that, given how many files have, while Commits has a row of them: nothing while
// none has, or commits aren't here, which may have changed more, and are said to be missing then.
export function sinceYoursSaid(
  count: number | undefined,
  how: ReviewMade["how"] | undefined,
  apart: PullApart | null | undefined,
): string | undefined {
  const isYours = how !== undefined && how !== "review" && how !== "threads";

  if (count === undefined || count === 0 || !isYours || isBehind(apart)) {
    return undefined;
  }

  return `${filesCount(count)} changed since your review`;
}

// Whether there are uncommitted changes that Files doesn't list as such, as while something else is
// selected in Commits, given how many files they change, while Commits has their row.
export function uncommittedUnlisted(
  count: number | undefined,
  selected: Selected | undefined,
): boolean {
  return (count ?? 0) > 0 && selected !== "uncommitted";
}

// What narrows the committed files, of what's selected in Commits: nothing while it's the
// uncommitted changes, or all the head's commits.
export function narrowedOf(selected: Selected | undefined): Narrowed | undefined {
  return selected === "uncommitted" || selected === "commits" ? undefined : selected;
}

// The commit or the range of commits selected in Commits, if one is.
export function commitsSelected(selected: Selected | undefined): SelectedIn | RangeIn | undefined {
  return selected === "uncommitted" ||
    selected === "sinceReview" ||
    selected === "commits" ||
    selected === "newOnBase"
    ? undefined
    : selected;
}

// The commits that what's selected goes from and to, by their hashes: of a commit, itself.
export function endsOf(selected: SelectedIn | RangeIn): Pick<RangeIn, "anchor" | "reached"> {
  return "hash" in selected
    ? { anchor: selected.hash, reached: selected.hash }
    : { anchor: selected.anchor, reached: selected.reached };
}

// Whether what's selected in Commits, if anything, is the other: the same commit or range, by its
// group and its ends, or else the same of the rest.
export function sameSelected(selected: Selected | undefined, other: Selected): boolean {
  const commits = commitsSelected(selected);
  const otherCommits = commitsSelected(other);

  if (commits === undefined || otherCommits === undefined) {
    return selected === other;
  }

  const ends = endsOf(commits);
  const otherEnds = endsOf(otherCommits);

  return (
    commits.group === otherCommits.group &&
    ends.anchor === otherEnds.anchor &&
    ends.reached === otherEnds.reached
  );
}

// Whether the sidebar has its tabs: while the comparison is read, and its head has a commit, and so
// commits to list.
export function hasTabs(comparison: Comparison | undefined): boolean {
  return comparison !== undefined && headOf(comparison).commit !== null;
}

// What's selected in Commits, of what the tab keeps selected, once the comparison is read, where it
// can be. Without tabs, the uncommitted changes, as all the sidebar lists. With a head other than
// the worktree, which has none, COMMITS's heading in their place, and in place of the changes since
// the last review, which was of the worktree. Until the tab starts with something, the uncommitted
// changes, or where there are none and the branch has commits, COMMITS's heading, so the work an
// agent committed shows.
export function selectedOf(
  kept: Selected | undefined,
  comparison: Comparison | undefined,
  uncommitted: Readonly<Record<WorktreeGroup, readonly string[]>>,
): Selected {
  if (comparison === undefined || headOf(comparison).commit === null) {
    return "uncommitted";
  }

  if (comparison.head !== null) {
    return kept === undefined || kept === "uncommitted" || kept === "sinceReview"
      ? "commits"
      : kept;
  }

  if (kept !== undefined) {
    return kept;
  }

  return uncommittedCount(uncommitted) === 0 && comparison.ahead > 0 ? "commits" : "uncommitted";
}

// The groups of files the sidebar lists, of what's selected in Commits: the worktree's, or the
// committed files.
export function groupsShown(selected: Selected): readonly GroupName[] {
  return selected === "uncommitted" ? worktreeGroups : ["committed"];
}

// The worktree as seen once its changes are listed at the commit the comparison has its HEAD at:
// that commit, and whether anything's uncommitted. None while HEAD has no commit, the head isn't the
// worktree, or the two were read at different commits, as one is read before the other once HEAD
// moves.
export interface Seen {
  head: string;
  uncommitted: boolean;
}

export function seenOf(
  uncommitted: Uncommitted,
  comparison: Comparison | undefined,
): Seen | undefined {
  const head = comparison?.head === null ? comparison.worktree.commit : null;

  return head === null || head !== uncommitted.head
    ? undefined
    : { head, uncommitted: uncommittedCount(uncommitted) > 0 };
}

// Whether the worktree's seen as it was seen before.
export function seenAgain(seen: Seen, before?: Seen): boolean {
  return seen.head === before?.head && seen.uncommitted === before.uncommitted;
}

// Whether HEAD moved since the worktree was seen before, leaving nothing uncommitted where something
// was, as once an agent commits all its work.
export function committedAway(before: Seen | undefined, seen: Seen): boolean {
  return (
    before !== undefined && before.uncommitted && !seen.uncommitted && seen.head !== before.head
  );
}
