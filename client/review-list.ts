import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";
import { placedByFile } from "./attachment";
import type { PlacedComment, Unsent } from "./attachment";
import type { Branch } from "./branch-review";
import { rangeNumbers } from "./comments";
import type { CommentTarget, ReviewComment } from "./comments";
import type { GroupName, OpenFile } from "./groups";
import type { NumberedLine } from "./lines";
import { numberIn } from "./numbering";
import type { CommentedFile } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

// A pending comment's line, as one of its file's diffs has it: the line, and the diff.
interface PlacedLine {
  line: NumberedLine;
  diff: CommentedFile["diff"];
}

// Where a pending comment's line is in its file's diffs as read now: as one has it, or that neither
// has it, or that they aren't read yet, or can't be.
export type Placed = PlacedLine | Unsent;

// The comment's line as one of its file's diffs has it, if one does.
function placedLine(placed: Placed): PlacedLine | undefined {
  return placed === "gone" || placed === "unread" ? undefined : placed;
}

// A comment the review lists, the lines it's on now, as its file's diffs place it, or where they
// don't, as it was made, where its line is in them, and whether it's sent as of the branch, by its
// lines in HEAD.
export interface ListedComment {
  comment: ReviewComment;
  target: CommentTarget;
  placed: Placed;
  committed: boolean;
}

// A file the review lists comments under: those sent as of the branch, or the others.
export interface ListedFile {
  path: string;
  committed: boolean;
  comments: ListedComment[];
}

// What the review lists of a comment: where its line is in the diff that has it, or why it isn't
// sent.
function listedOf({ comment, placement }: PlacedComment): ListedComment {
  const committed = placement.base !== null;

  if (placement.located === undefined) {
    return { comment, target: comment, placed: placement.unsent, committed };
  }

  const { target, line } = placement.located;

  return { comment, target, placed: { line, diff: placement.diff }, committed };
}

// The diff of a file, as read now, if it is, with what the review numbers its lines by, unless it was
// read of other lines of the index than the other, and where it's read with them, every line of the
// version it goes to.
type DiffOf = (
  file: CommentedFile,
) => (Pick<Diff, "hunks" | "review" | "kind"> & Partial<Pick<Diff, "contents">>) | undefined;

// The comments pending, by the file each is on, with where each one's line is in the file's diffs,
// as read now, if they are, in the order the review sends them: each file by path, and each file's
// comments in the order of their lines in its unstaged diff and then its staged one, comments on one
// line in the order they were made, and after them those on lines neither diff has, or whose diffs
// aren't read, in the order they were made, and after all of those files, each again with those sent
// as of the branch, as it's read now, if it is, in the order of their lines in its diff.
export function reviewList(
  comments: readonly ReviewComment[],
  diffOf: DiffOf,
  branch?: Branch | null,
): ListedFile[] {
  return placedByFile(comments, diffOf, branch).map((file) => ({
    path: file.path,
    committed: file.base !== null,
    comments: file.comments.map(listedOf),
  }));
}

// The file a comment's on, as a group lists it: the staged diff's in STAGED, and the unstaged
// diff's in MODIFIED, or else UNTRACKED, and where none of the worktree's groups lists it, as a file
// without uncommitted changes, in COMMITTED FILES, which `listed` has as the branch's. Undefined if
// none lists it.
export function openFileOf(
  { diff, path }: CommentedFile,
  listed: Readonly<Record<GroupName, readonly string[]>>,
): OpenFile | undefined {
  const names: GroupName[] =
    diff === "staged" ? ["staged", "committed"] : ["modified", "untracked", "committed"];

  const group = names.find((name) => listed[name].includes(path));

  return group === undefined ? undefined : { group, path };
}

// The file whose diff has the comment's line, if one does.
export function fileOf({ comment, placed }: ListedComment): CommentedFile | undefined {
  const line = placedLine(placed);

  return line === undefined ? undefined : { diff: line.diff, path: comment.path };
}

// The same, as a group lists it, if one does.
export function fileShowing(
  comment: ListedComment,
  listed: Readonly<Record<GroupName, readonly string[]>>,
): OpenFile | undefined {
  const file = fileOf(comment);

  return file === undefined ? undefined : openFileOf(file, listed);
}

// The number a comment's line is labelled with: its number in the diff that has it, on the comment's
// side, or else the number the review has it at.
function lineNumberOf({ target, placed }: ListedComment): number {
  const shown = placedLine(placed);

  return (shown === undefined ? undefined : numberIn(shown.line, target.side)) ?? target.line;
}

// How many comments are pending on each file, by its path.
export function pendingCounts(comments: readonly ReviewComment[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();

  for (const { path } of comments) {
    counts.set(path, (counts.get(path) ?? 0) + 1);
  }

  return counts;
}

// How many comments are pending on the file a group lists, whichever of its diffs has their lines.
export function pendingOn(counts: ReadonlyMap<string, number>, { path }: OpenFile): number {
  return counts.get(path) ?? 0;
}

const marks = { context: "", removed: "\u2212", added: "+" };

// What says, after a comment's lines in the review, what has them, where it's not the unstaged diff:
// the branch, for one sent as of it, or else the staged diff.
function markOf(committed: boolean, diff: CommentedFile["diff"]): string {
  if (committed) {
    return " committed";
  }

  return diff === "staged" ? " staged" : "";
}

// What a comment's line is labelled with in the review: its number in the diff that has it, marked
// as removed or added there, or else the number the review has it at, or for a comment on several
// lines, their numbers as the review has them, and whether the branch has them, or the staged diff.
export function lineLabel(listed: ListedComment): string {
  const placed = placedLine(listed.placed);
  const range = rangeNumbers(listed.target);
  const number = String(lineNumberOf(listed));

  if (placed === undefined) {
    return range ?? number;
  }

  return `${range ?? marks[placed.line.kind] + number}${markOf(listed.committed, placed.diff)}`;
}

// What the button that shows a comment in its diff is called: by its line, or its lines.
export function linkLabel(listed: ListedComment): string {
  const range = rangeNumbers(listed.target);
  const lines = range === undefined ? `line ${String(lineNumberOf(listed))}` : `lines ${range}`;

  return `Show ${lines} of ${listed.comment.path}`;
}

// What's said of a comment's line in the review, after its label: the line, as its diff has it, or
// that neither of its file's diffs has it now, or nothing while they aren't read.
export function lineNote(placed: Placed): string {
  if (placed === "gone") {
    return "No longer in its diffs";
  }

  return placed === "unread" ? "" : placed.line.text;
}

// What the sidebar says of a file's comments pending.
export function pendingLabel(count: number): string {
  return count === 1 ? "1 pending comment" : `${count} pending comments`;
}
