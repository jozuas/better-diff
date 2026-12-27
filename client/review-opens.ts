import { betweenRead } from "./committed-files";
import type { Between } from "./committed-files";
import { otherHead } from "./compared-model";
import type { Compared } from "./compared-model";
import type { Changes, WorktreeGroup } from "./groups";
import type { Opens, OpensNow } from "./review-list";

// Whether what the tab compares takes comments: unless its head is another than the worktree, which
// no agent in the workspace is at work on.
function takesComments(compared: Compared | undefined): boolean {
  return compared === undefined || !otherHead(compared);
}

// What the diffs of the branch's committed files go between, of what the tab compares, as a comment
// pressed in the review opens one of them where the uncommitted changes haven't its file: from where
// the comparison starts to HEAD, while it takes comments. None where the comparison starts nowhere.
export function branchBetween(compared: Compared | undefined): Between | undefined {
  return takesComments(compared) ? betweenRead(compared?.comparison, { kind: "all" }) : undefined;
}

// What's selected in Commits, of what the tab compares, once its files are read, unless that's the
// uncommitted changes, or what's new on the base, whose diffs show no threads.
function opensNow({ selected, committed }: Compared): OpensNow | undefined {
  const shown = selected === "uncommitted" ? undefined : committed;

  if (shown === undefined || (shown.reviewed === undefined && !shown.commentable)) {
    return undefined;
  }

  const { files, commit, commits, between } = shown;

  return {
    selected,
    files: files.map(({ path }) => path),
    between: commit === undefined && commits === undefined ? undefined : between,
  };
}

// The branch's committed files, by their paths, once they're listed, and whether they're still to be.
export interface BranchFiles {
  paths: readonly string[];
  isReading: boolean;
}

// The files a comment pressed in the review opens one of, of what the tab compares, once the
// uncommitted changes are listed: those the worktree's groups list, and as COMMITTED FILES, the
// branch's, given, with where their diffs go from, and what's selected now. None while the head is
// another than the worktree.
export function reviewOpens(
  compared: Compared | undefined,
  changes: Pick<Changes, WorktreeGroup> | undefined,
  { paths, isReading }: BranchFiles,
): Opens | undefined {
  return takesComments(compared) && changes !== undefined
    ? {
        modified: changes.modified,
        untracked: changes.untracked,
        staged: changes.staged,
        committed: paths,
        from: branchBetween(compared)?.from,
        now: compared && opensNow(compared),
        isReading,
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
