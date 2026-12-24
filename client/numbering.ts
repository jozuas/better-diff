import type { RpcOutput } from "@getpaseo/plugin";

import type { LineMap, diffRpc } from "../shared/diff";
import { backward, forward } from "../shared/versions";
import type { CommentTarget, NumberedFile } from "./comments";
import type { NumberedLine } from "./lines";
import type { Side } from "./side-by-side";

type Diff = RpcOutput<typeof diffRpc>;

type Review = NonNullable<Diff["review"]>;

// A file's uncommitted diff, as a group shows it: unstaged, from the index to the worktree, or
// staged, from HEAD to the index.
export interface CommentedFile {
  diff: "unstaged" | "staged";
  path: string;
}

// A file's diff whose lines can be commented on: an uncommitted one, a committed one that goes to one
// of HEAD's commits, of the file the uncommitted changes have at the path, or one of the changes
// since the last review, which goes to the worktree.
export interface CommentableDiff {
  diff: CommentedFile["diff"] | "committed" | "sinceReview";
  path: string;
}

// A version of a file the review numbers lines in, which a comment's line is in: HEAD's, or the
// worktree's. Not a column of a diff, old or new, which shows one only in an uncommitted diff.
export type Version = "head" | "worktree";

// The side a comment is kept on for a line of each version, as the review the agent reads, of the
// worktree's uncommitted changes, has them: HEAD on its old side, and the worktree on its new one.
const sides = { head: "old", worktree: "new" } as const;

const versions = { old: "head", new: "worktree" } as const;

// The side a comment on a line of the version is kept on.
export function sideOf(version: Version): Side {
  return sides[version];
}

// A line a comment's on, as it's kept: by its side, which tells its version, and its number there.
type LineKept = Pick<CommentTarget, "side" | "line">;

// The version the line a comment's kept on is in.
export function versionOf({ side }: Pick<LineKept, "side">): Version {
  return versions[side];
}

// Whether the two are the same line of a file, of the same version.
export function isSameLine(one: LineKept, other: LineKept): boolean {
  return versionOf(one) === versionOf(other) && one.line === other.line;
}

// Tells a file's diff apart from others.
export function fileKey({ diff, path }: CommentedFile): string {
  return JSON.stringify([diff, path]);
}

// The line's number in the column of its diff, old or new, if it's in it.
export function numberIn(line: NumberedLine, column: Side): number | undefined {
  return column === "old" ? line.oldNumber : line.newNumber;
}

// How the review numbers a diff's lines in one of its versions: the column of the diff, old or new,
// whose lines it numbers there, and what a line's number in that column is in the version, or
// undefined where the version doesn't have the line.
interface Renumbering {
  column: Side;
  number: (number: number) => number | undefined;
}

// The kinds of diff read with how the review numbers their lines.
type ReviewedDiff = Exclude<CommentableDiff["diff"], "sinceReview">;

// How the review numbers a diff's lines, in each of its versions.
export type Numbering = Record<Version, Renumbering>;

// A diff the review numbers lines by, between HEAD and the index, or the index and the worktree, or
// from the version a committed diff goes to to HEAD, and which way: forward from the version it goes
// from to the one it goes to, or backward.
type Move = readonly [diff: "toHead" | "staged" | "unstaged", step: typeof forward];

// Where a diff has the lines the review numbers in one of its versions: the column that shows that
// version, or the one nearest it, and the diffs, in turn, that number a line of that column's
// version in the review's.
interface ReadFrom {
  column: Side;
  moves: readonly Move[];
}

// Where each kind of diff has the lines the review numbers in HEAD, and in the worktree. A staged
// diff goes from HEAD to the index, which the unstaged diff numbers in the worktree; an unstaged
// one from the index, which the staged diff numbers in HEAD, to the worktree; and a committed one
// to a commit, which the diff from that numbers in HEAD, and the staged diff and then the unstaged
// one in the worktree, and shows none of either in its old column.
const readFrom: Record<ReviewedDiff, Record<Version, ReadFrom>> = {
  staged: {
    head: { column: "old", moves: [] },
    worktree: { column: "new", moves: [["unstaged", forward]] },
  },
  unstaged: {
    head: { column: "old", moves: [["staged", backward]] },
    worktree: { column: "new", moves: [] },
  },
  committed: {
    head: { column: "new", moves: [["toHead", forward]] },
    worktree: {
      column: "new",
      moves: [
        ["toHead", forward],
        ["staged", forward],
        ["unstaged", forward],
      ],
    },
  },
};

// The diff that has the lines of each of the review's versions, which the review has none of where
// that diff numbers none: the staged one goes from HEAD, and the unstaged one to the worktree.
const reviewedBy = { head: "staged", worktree: "unstaged" } as const;

// The line at the number's number once each of the diffs, by its hunks, has taken it one step its
// way, in turn, or undefined once one of them doesn't have the line.
function through(
  moves: readonly (readonly [LineMap, typeof forward])[],
  number: number,
): number | undefined {
  let at = number;

  for (const [hunks, step] of moves) {
    const next = step(hunks, at);

    if (next === undefined) {
      return undefined;
    }

    at = next;
  }

  return at;
}

// How the review numbers the lines of the column readFrom has of a diff in the version: by the
// diffs readFrom has, in turn, and none where one of them numbers none, or the diff that has the
// version's lines does, as the review then has none of them.
function renumbering({ column, moves }: ReadFrom, review: Review, version: Version): Renumbering {
  const maps = moves.flatMap(([diff, step]) => {
    const map = review[diff];

    return map === undefined ? [] : [[map, step] as const];
  });

  const known = review[reviewedBy[version]] !== undefined && maps.length === moves.length;

  return { column, number: (number) => (known ? through(maps, number) : undefined) };
}

// How the review numbers the lines of the file's diff, by what it was read with, in each of its
// versions.
function numberingIn(diff: ReviewedDiff, read: Review): Numbering {
  const review = { toHead: [], ...read };

  return {
    head: renumbering(readFrom[diff].head, review, "head"),
    worktree: renumbering(readFrom[diff].worktree, review, "worktree"),
  };
}

// The line's number in the version, as the review numbers it, if the version has it.
export function numbered(
  line: NumberedLine,
  version: Version,
  numbering: Numbering,
): number | undefined {
  const { column, number: renumber } = numbering[version];
  const number = numberIn(line, column);

  return number === undefined ? undefined : renumber(number);
}

// What tells how a diff's lines can be commented on: the side an uncommitted diff is of, none for a
// committed one, where it was read with how the review numbers its lines, the path the uncommitted
// changes have its file at, and whether it's of the changes since the last review.
interface Shown {
  side: CommentedFile["diff"] | undefined;
  review: Pick<Review, "path"> | undefined;
  sinceReview: boolean;
}

// The file a diff's lines are commented on as, of the file a group lists at the path: an
// uncommitted diff's, at that path, as is one's since the last review, and a committed one's, where
// it was read with how the review numbers its lines, at the path the uncommitted changes have the
// file at. Undefined for a committed diff read without it, whose lines can't be commented on.
export function commentableDiff(
  path: string,
  { side, review, sinceReview }: Shown,
): CommentableDiff | undefined {
  if (side !== undefined) {
    return { diff: side, path };
  }

  if (sinceReview) {
    return { diff: "sinceReview", path };
  }

  return review === undefined ? undefined : { diff: "committed", path: review.path };
}

// How the review numbers the lines of a diff since the last review: those of the worktree, which it
// goes to, as the diff does, and none in HEAD, as the lines HEAD has aren't known, since it's read
// without the file's other diffs.
const sinceReviewNumbering: Numbering = {
  // Stryker disable next-line StringLiteral: no line is numbered in HEAD, whichever column has it.
  head: { column: "new", number: (): undefined => {} },
  worktree: { column: "new", number: (number) => number },
};

// The file of the diff, with how the review numbers the diff's lines, by what it was read with, if
// it was, as a diff since the last review needn't be.
export function reviewedFile(
  { diff, path }: CommentableDiff,
  { review }: Pick<Diff, "review">,
): NumberedFile | undefined {
  if (diff === "sinceReview") {
    return { path, numbering: sinceReviewNumbering };
  }

  return review === undefined ? undefined : { path, numbering: numberingIn(diff, review) };
}
