import { mostCommittedFiles } from "../shared/comparison";
import type { CommittedFile } from "../shared/comparison";
import { commitSections } from "./commit-lists";
import type { CommitRange } from "./commit-lists";
import { headOf } from "./comparison";
import type { Comparison, SelectedCommit } from "./comparison";
import { groups, underFilter } from "./groups";
import type { CommitGroup, GroupName, OpenFile } from "./groups";
import { commitsOf } from "./refresh";
import type { Narrowed, Selected } from "./tab-state";

// What narrows the committed files, once the commit selected is read: nothing, all that's new on
// the base, or the commit, which its group still lists.
export type Narrowing =
  | { kind: "all"; commit?: undefined }
  | { kind: "newOnBase"; commit?: undefined }
  | { kind: "commit"; group: CommitGroup; commit: SelectedCommit };

// What narrows the committed files, from what the tab keeps, and the commit it keeps selected as
// read: nothing once the commit's group no longer lists it, as once it's amended or rebased.
function narrowingOf(narrowed: Narrowed | undefined, selected: SelectedCommit | null): Narrowing {
  if (narrowed === undefined) {
    return { kind: "all" };
  }

  if (narrowed === "newOnBase") {
    return { kind: "newOnBase" };
  }

  return selected === null
    ? { kind: "all" }
    : { kind: "commit", group: narrowed.group, commit: selected };
}

// The commits a committed diff goes between: from none, every file the other has is new.
export interface Between {
  from: string | null;
  to: string;
}

// What the committed files' diffs go between, as narrowed: a commit's, from its first parent to it,
// and else from where the comparison starts, to the head, or to the base for what's new on it. None
// where the comparison starts nowhere, as without a base or common history.
function betweenOf(comparison: Comparison, narrowing: Narrowing): Between | undefined {
  if (narrowing.kind === "commit") {
    return { from: narrowing.commit.parent, to: narrowing.commit.hash };
  }

  const { mergeBase, base } = comparison;
  const to = narrowing.kind === "all" ? headOf(comparison).commit : (base?.commit ?? null);

  return mergeBase === null || to === null ? undefined : { from: mergeBase, to };
}

// What lists the files that differ between two commits, as commits.files does.
type ListFiles = (input: Between & { directory: string }) => Promise<{ files: CommittedFile[] }>;

// A query of the files that differ between two commits.
interface FilesQuery {
  queryKey: (string | undefined)[];
  queryFn: () => Promise<CommittedFile[]>;
  staleTime: number;
}

// The query of the files that differ between the commits the committed files' diffs go between, in
// the directory's repository, none where they go between nothing: the same for every view that
// lists them, so that one read serves them all, and of the directory's commits, as every query
// that's read again only once those may have changed is, and never for having been read long ago.
export function committedFilesQuery(
  directory: string,
  between: Between | undefined,
  listFiles: ListFiles,
): FilesQuery {
  return {
    queryKey: [...commitsOf(directory), "committed files", JSON.stringify(between)],
    queryFn: async () => {
      if (between === undefined) {
        return [];
      }

      const listed = await listFiles({ directory, ...between });

      return listed.files;
    },
    staleTime: Infinity,
  };
}

// What the committed files' group is called, as narrowed.
function committedTitle(narrowing: Narrowing): string {
  if (narrowing.kind === "commit") {
    return `FILES IN ${narrowing.commit.short}`;
  }

  return narrowing.kind === "all" ? groups.committed.title : "FILES NEW ON BASE";
}

// What the committed files' view says while it lists none, as narrowed.
function emptyCommitted(comparison: Comparison, narrowing: Narrowing): string {
  const { base, mergeBase, ahead, behind } = comparison;

  if (narrowing.kind === "commit") {
    return "No changes";
  }

  if (base === null) {
    return "No base branch";
  }

  if (mergeBase === null) {
    return "No common history";
  }

  if (narrowing.kind === "newOnBase") {
    return behind === 0 ? `No new commits on ${base.name}` : "No changes";
  }

  return ahead === 0 ? `No commits since ${base.name}` : "No changes";
}

// How many commits there are, as it's written.
function commitsText(count: number): string {
  return count === 1 ? "1 commit" : `${count} commits`;
}

// What the committed files' view says above them of the commits they're the files of, while no
// commit is selected, whose bar says it: the head's since it left the base, or what's new on the
// base since, by the names of the two and how many commits they are, so that neither view is taken
// for the other. Nothing where there are none, which the view says in their place.
function rangeOf(comparison: Comparison, narrowing: Narrowing): string | undefined {
  const { base, mergeBase, ahead, behind } = comparison;

  if (narrowing.kind === "commit" || base === null || mergeBase === null) {
    return undefined;
  }

  const head = headOf(comparison).name;

  if (narrowing.kind === "newOnBase") {
    return behind === 0
      ? undefined
      : `New on ${base.name} since ${head} \u00B7 ${commitsText(behind)}`;
  }

  return ahead === 0 ? undefined : `${head} since ${base.name} \u00B7 ${commitsText(ahead)}`;
}

// The committed files, as the sidebar lists them and the view shows their diffs.
export interface Committed {
  title: string;
  // What their view says while there are none.
  empty: string;
  // What their view says above them of the commits they're the files of, while no commit is
  // selected and there are some.
  range: string | undefined;
  // What their diffs go between, if anything.
  between: Between | undefined;
  // What their view shows, which tells it apart from views of others: the same while the commits
  // their diffs go between move, as HEAD does once an agent commits, so that the view stays where
  // it is as their diffs change.
  view: string;
  // Whether their diffs are read with how the review numbers their lines, so that those HEAD has
  // can be commented on: while the head is the worktree, which an agent in the workspace works on,
  // and they go to the commit HEAD is at.
  commentable: boolean;
  files: readonly CommittedFile[];
  // The commit selected, if one is, whose bar shows above its files.
  commit: SelectedCommit | undefined;
  // What's selected in Commits that they're the files of: a commit, all that's new on the base, or
  // all the head's commits.
  selected: Selected;
}

// What a view of the committed files of the commit with the hash shows.
function commitView(hash: string): string {
  return JSON.stringify(["commit", hash]);
}

// What a view of the committed files shows, as narrowed: the commit selected, by its hash, or else
// all the head's commits or all that's new on the base, of the base and the head as picked, by
// their names, which stay as they are while the branches they name move.
function viewOf({ picked }: Comparison, narrowing: Narrowing): string {
  return narrowing.kind === "commit"
    ? commitView(narrowing.commit.hash)
    : JSON.stringify([narrowing.kind, picked]);
}

// What's selected in Commits that the committed files are the files of, as narrowed.
function selectionOf(narrowing: Narrowing): Selected {
  if (narrowing.kind === "commit") {
    return { group: narrowing.group, hash: narrowing.commit.hash };
  }

  return narrowing.kind === "all" ? "commits" : "newOnBase";
}

export function committedOf(
  comparison: Comparison,
  narrowing: Narrowing,
  files: readonly CommittedFile[],
): Committed {
  const between = betweenOf(comparison, narrowing);

  return {
    title: committedTitle(narrowing),
    empty: emptyCommitted(comparison, narrowing),
    range: rangeOf(comparison, narrowing),
    between,
    view: viewOf(comparison, narrowing),
    commentable: comparison.head === null && between?.to === comparison.worktree.commit,
    files,
    commit: narrowing.commit,
    selected: selectionOf(narrowing),
  };
}

// What a view of files of the group shows, as what's selected in Commits that lists them: the
// uncommitted changes, for one of the worktree's groups, and for the committed files, what they're
// the files of, once they're read.
export function viewShows(group: GroupName, committed?: Committed): Selected | undefined {
  return group === "committed" ? committed?.selected : "uncommitted";
}

// The files whose diffs one view shows, of those listed: the first so many, and how many it leaves
// out.
// The committed files a view shows, and how many it leaves out.
interface Viewed {
  shown: CommittedFile[];
  left: number;
}

function viewed(files: readonly CommittedFile[], most: number): Viewed {
  return { shown: files.slice(0, most), left: Math.max(0, files.length - most) };
}

// The committed files whose diffs a view shows: those selected, at the paths, whatever the filter,
// or else those the sidebar lists under the filter, the first so many, in the order it lists them,
// and how many it leaves out.
export function committedView(
  committed: Pick<Committed, "files"> | undefined,
  selected: readonly string[] | undefined,
  filter: string,
): Viewed {
  const files = committed?.files ?? [];

  const listed =
    selected === undefined
      ? underFilter(files, filter)
      : files.filter(({ path }) => selected.includes(path));

  return viewed(listed, mostCommittedFiles);
}

// The file at the path, as the committed files list it, or else as one that's neither renamed nor
// a submodule.
function committedFile(files: readonly CommittedFile[], path: string): CommittedFile {
  return files.find((file) => file.path === path) ?? { path, renamedFrom: null, submodule: false };
}

// What a view says of the files it leaves out, and where they are.
export function leftOutText(left: number): string {
  return left === 1
    ? "1 more file: open it from the file list"
    : `${left} more files: open them from the file list`;
}

// What reading the commit the tab keeps selected takes: its hash, and the commits its group lists.
// None while no commit is selected, the comparison isn't read, or its group lists none.
export function selectedRead(
  comparison: Comparison | undefined,
  narrowed: Narrowed | undefined,
): (CommitRange & { hash: string }) | undefined {
  if (
    comparison === undefined ||
    narrowed === undefined ||
    // Stryker disable next-line ConditionalExpression,StringLiteral: all that's new on the base has no group, so no group's commits are found for it all the same.
    narrowed === "newOnBase"
  ) {
    return undefined;
  }

  const range = commitSections(comparison).find(({ group }) => group === narrowed.group)?.range;

  return range === undefined ? undefined : { hash: narrowed.hash, ...range };
}

// Whether the tab keeps a commit selected that its group no longer lists, as read.
export function selectionGone(
  selected: SelectedCommit | null | undefined,
  narrowed: Narrowed | undefined,
): boolean {
  return selected === null && narrowed !== undefined && narrowed !== "newOnBase";
}

// What a view of committed files has above them: the bar of the commit selected, if one is, or else
// what says which commits they're the files of, while there are some.
export type Above = Pick<Committed, "commit" | "range">;

const nothingAbove: Above = { commit: undefined, range: undefined };

// What a file's bar has above it, opened on its own: for a committed file, what the view of the
// committed files it's one of has, and else nothing.
export function aboveFile(group: GroupName, committed: Committed | undefined): Above {
  return (group === "committed" ? committed : undefined) ?? nothingAbove;
}

// What tells a view of one file apart from the views of others: its group and its path, and for a
// committed file, what the committed files' view shows, so that it stays as HEAD moves.
export function fileViewKey({ group, path }: OpenFile, committed: Committed | undefined): string {
  return JSON.stringify([group, path, group === "committed" ? committed?.view : undefined]);
}

// What reading the committed files takes: what their diffs go between, once the comparison is read
// and what narrows them is known, where they go between anything.
export function betweenRead(
  comparison: Comparison | undefined,
  narrowing: Narrowing | undefined,
): Between | undefined {
  return comparison === undefined || narrowing === undefined
    ? undefined
    : betweenOf(comparison, narrowing);
}

// What narrows the committed files, once the commit the tab keeps selected is read, null where none
// is, or its group no longer lists it: unknown until then.
export function narrowingRead(
  narrowed: Narrowed | undefined,
  selected: SelectedCommit | null | undefined,
): Narrowing | undefined {
  return selected === undefined ? undefined : narrowingOf(narrowed, selected);
}

// What tells the queries of the committed files' diffs apart: the commits the diffs go between.
export function betweenKey(committed: Committed | undefined): string {
  return JSON.stringify(committed?.between ?? null);
}

// What reading the diff of the committed file at the path takes: the commits it goes between, and
// the file as listed. None while the committed files' diffs go between nothing.
export function committedInput(
  committed: Committed | undefined,
  path: string,
): (Between & { file: CommittedFile }) | undefined {
  return committed?.between === undefined
    ? undefined
    : { ...committed.between, file: committedFile(committed.files, path) };
}
