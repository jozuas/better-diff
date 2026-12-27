import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";
import type { LineChange } from "../shared/placing";
import type { CommentPlace } from "../shared/posting";
import { placedByFile } from "./attachment";
import type { PlacedComment, Sent, ShownIn, Unsent } from "./attachment";
import type { Branch } from "./branch-review";
import { rangeNumbers } from "./comments";
import type { CommentTarget, ReviewComment } from "./comments";
import type { Between } from "./committed-files";
import { byPlace } from "./file-place";
import type { FilePlace } from "./file-place";
import type { GroupName, OpenFile } from "./groups";
import type { NumberedLine } from "./lines";
import { numberIn } from "./numbering";
import type { CommentedFile } from "./numbering";
import { placeNote } from "./place-said";
import { changeSaid, goneFor } from "./review-text";
import type { Selected } from "./tab-state";

type Diff = RpcOutput<typeof diffRpc>;

// A pending comment's line, as one of its file's diffs has it: the line, and the diff.
type PlacedLine = ShownIn & { line: NumberedLine };

// Where a pending comment's line is in its file's diffs as read now: as one has it, or that none has
// it, or that they aren't read yet, or can't be.
type Placed = PlacedLine | Unsent;

// The comment's line as one of its file's diffs has it, if one does.
function placedLine(placed: Placed): PlacedLine | undefined {
  return placed === "gone" || placed === "unread" ? undefined : placed;
}

// A comment the review lists, the lines it's on now, as its file's diffs place it, or where they
// don't, as it was made, where its line is in them, what the first of its lines says there, and where
// its line is among its file's lines in the worktree, and for one sent as of the branch, the base, by
// its name, and else null. And how the lines it was made on have changed since, if they have.
export interface ListedComment {
  comment: ReviewComment;
  target: CommentTarget;
  placed: Placed;
  text: string;
  order: number;
  base: string | null;
  change: LineChange | undefined;
}

// A file the review lists comments under.
export interface ListedFile {
  path: string;
  comments: ListedComment[];
}

// A comment's lines as the diff that shows it numbers them, where it's sent of the branch, which numbers
// them as HEAD does: as many lines on as that diff has the last of them.
function numberedAsShown({ located: { target }, shownIn, order, base }: Sent): CommentTarget {
  const by = base === null || shownIn.diff === "committed" ? 0 : order - target.line;
  const { start, line } = target;

  return start === undefined
    ? { ...target, line: line + by }
    : { ...target, line: line + by, start: { ...start, line: start.line + by } };
}

// What the review lists of a comment: where its line is in the diff that has it, or why it isn't
// sent.
function listedOf({ comment, placement, change }: PlacedComment): ListedComment {
  const { base } = placement;

  if (placement.located === undefined) {
    return {
      comment,
      target: comment,
      placed: placement.unsent,
      text: "",
      order: comment.line,
      base,
      change,
    };
  }

  const { located, shownIn, order } = placement;
  const { line, lines, from } = located;
  const { text } = lines[from] ?? line;
  const target = numberedAsShown(placement);

  return { comment, target, placed: { line, ...shownIn }, text, order, base, change };
}

// The diff of a file, as read now, if it is, with what the review numbers its lines by, unless it was
// read of other lines of the index than the other, and where it's read with them, every line of the
// version it goes to.
type DiffOf = (
  file: CommentedFile,
) => (Pick<Diff, "hunks" | "review" | "kind"> & Partial<Pick<Diff, "contents">>) | undefined;

// Where the review lists a comment, by its line in the worktree: after all those of its file where none
// of its diffs has that now.
function placeIn({ comment: { path }, placed, order }: ListedComment): FilePlace {
  return { path, line: placed === "gone" ? Number.MAX_SAFE_INTEGER : order };
}

// The comments pending, by the file each is on, with where each one's line is in the file's diffs,
// as read now, if they are, in the order someone reads them, which isn't the one the review sends them
// in: each file once, by path, and its comments in the order of their lines in the worktree, whichever
// diff has them and whatever they're sent as a review of, and after them those on lines none has.
export function reviewList(
  comments: readonly ReviewComment[],
  diffOf: DiffOf,
  branch?: Branch | null,
): ListedFile[] {
  const listed = placedByFile(comments, diffOf, branch)
    .flatMap((file) => file.comments.map(listedOf))
    .toSorted((one, other) => byPlace(placeIn(one), placeIn(other)));

  return [...new Set(listed.map(({ comment }) => comment.path))].map((path) => ({
    path,
    comments: listed.filter(({ comment }) => comment.path === path),
  }));
}

// What's selected in Commits, while it isn't the uncommitted changes, the files it lists, and for a
// commit, or a range of them, of the head's, what their diffs go between.
export interface OpensNow {
  selected: Selected;
  files: readonly string[];
  between: Between | undefined;
}

// The files a comment pressed in the review opens one of, as each group lists them, and where the
// committed ones' diffs go from, if anywhere. And what's selected now, which shows a thread where it
// can.
export interface Opens extends Readonly<Record<GroupName, readonly string[]>> {
  from?: string | null | undefined;
  now?: OpensNow | undefined;
  // Whether the committed ones are still to be listed, so that one that isn't may yet be.
  isReading?: boolean | undefined;
}

// A file, by its path, and which of its diffs has a comment's line.
export type ShownFile = ShownIn & { path: string };

const groupsOf: Record<ShownIn["diff"], readonly GroupName[]> = {
  staged: ["staged", "committed"],
  unstaged: ["modified", "untracked", "committed"],
  committed: ["committed"],
};

// The file a comment's on, as a group lists it: the staged diff's in STAGED, and the unstaged
// diff's in MODIFIED, or else UNTRACKED, and where none of the worktree's groups lists it, as a file
// without uncommitted changes, in COMMITTED FILES, which `listed` has as the branch's, and that alone
// for a line of the merge base, where its diffs go from that. Undefined if none lists it.
export function openFileOf(file: ShownFile, listed: Opens): OpenFile | undefined {
  const { diff, path } = file;

  if (file.diff === "committed" && file.from !== listed.from) {
    return undefined;
  }

  const group = groupsOf[diff].find((name) => listed[name].includes(path));

  return group === undefined ? undefined : { group, path };
}

// The file whose diff has the comment's line, if one does, and which diff that is.
export function fileOf({ comment, placed }: ListedComment): ShownFile | undefined {
  const line = placedLine(placed);

  if (line === undefined) {
    return undefined;
  }

  const { path } = comment;

  return line.diff === "committed"
    ? { diff: line.diff, from: line.from, path }
    : { diff: line.diff, path };
}

// The same, as a group lists it, if one does.
export function fileShowing(comment: ListedComment, listed: Opens): OpenFile | undefined {
  const file = fileOf(comment);

  return file === undefined ? undefined : openFileOf(file, listed);
}

// The number a comment's line is labelled with: its number in the diff that has it, on the comment's
// side, or else the number the review has it at.
function lineNumberOf({ target, placed, base }: ListedComment): number {
  const shown = base === null ? placedLine(placed) : undefined;

  return (shown && numberIn(shown.line, target.side)) ?? target.line;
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

// Whether a comment's line, or the last of several, is removed in the diff that has it, or while none is
// known to, whether it was as the comment was made.
export function isOnRemoved({ target, placed }: Pick<ListedComment, "target" | "placed">): boolean {
  const kind = placedLine(placed)?.line.kind ?? (target.side === "old" ? "removed" : "context");

  return kind === "removed";
}

const marks = { context: "", removed: "\u2212", added: "+" };

// What a comment's line is labelled with in the review: its number in the diff that has it, marked
// as removed or added there, or else the number the review has it at, or for a comment on several
// lines, their numbers as the review has them.
export function lineLabel(listed: ListedComment): string {
  const placed = placedLine(listed.placed);
  const mark = placed === undefined ? "" : marks[placed.line.kind];

  return rangeNumbers(listed.target) ?? mark + String(lineNumberOf(listed));
}

// What's said after a comment's line of what has it, where it isn't simply one of the branch's: that a
// line uncommitted changes changed isn't committed, or the base, by its name, of a line the branch left
// it with.
export function lineTag({ target, base, placed }: ListedComment): string | undefined {
  if (base !== null) {
    return target.side === "old" ? `on ${base}` : undefined;
  }

  const line = placedLine(placed)?.line;

  return line === undefined || line.kind === "context" ? undefined : "uncommitted";
}

// What the button that shows a comment in its diff is called: by its line, or its lines.
export function linkLabel(listed: ListedComment): string {
  const range = rangeNumbers(listed.target);
  const lines = range === undefined ? `line ${String(lineNumberOf(listed))}` : `lines ${range}`;

  return `Show ${lines} of ${listed.comment.path}`;
}

// What's after the label of a comment's line in the review, and whether that's the line's own text.
interface LineNote {
  note: string;
  isText: boolean;
}

// The line, the first of several, as its diff has it, or what's said of it: that neither of its file's
// diffs has it now, or that it's blank. Nothing while they aren't read.
export function lineNote({ placed, text }: Pick<ListedComment, "placed" | "text">): LineNote {
  if (placed === "gone") {
    return { note: goneFor, isText: false };
  }

  return placed !== "unread" && text.trim() === ""
    ? { note: "Blank line", isText: false }
    : { note: text, isText: true };
}

interface CommentNotes {
  said: string;
  // Whether it asks nothing of the viewer.
  isQuiet: boolean;
}

// What there is to say of a comment under what it says, if anything: that the lines it was made on have
// changed since, and of where it goes on the pull request, the viewer's own or not, which asks something
// of them on another's alone.
export function notesOn(
  { change }: Pick<ListedComment, "change">,
  at: CommentPlace | undefined,
  isOwn: boolean,
): CommentNotes | undefined {
  const goes = placeNote(at, isOwn);
  const notes = [change && changeSaid(change), goes].filter((note) => note !== undefined);

  return notes.length === 0
    ? undefined
    : { said: notes.join(" \u00B7 "), isQuiet: isOwn || goes === undefined };
}

// What the sidebar says of a file's comments pending.
export function pendingLabel(count: number): string {
  return count === 1 ? "1 pending comment" : `${count} pending comments`;
}
