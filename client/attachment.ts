import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginCommandCapabilities } from "@getpaseo/plugin/client";

import type { diffRpc } from "../shared/diff";
import { placedIn, versionsOf } from "./anchors";
import type { Versions } from "./anchors";
import { rangeLabel } from "./comments";
import type { CommentTarget, NumberedFile, ReviewComment } from "./comments";
import { numberLines, unchangedLines } from "./lines";
import type { NumberedLine } from "./lines";
import { numbered, reviewedFile, versionOn } from "./numbering";
import type { CommentedFile, Numbering, Version } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

type Hunk = Diff["hunks"][number];

type LineOnSide = Pick<CommentTarget, "side" | "line">;

type SendOptions = NonNullable<
  Parameters<ReturnType<PluginCommandCapabilities["paseo"]["agents"]["ref"]>["send"]>[1]
>;

// What Paseo's own diff sends an agent its review comments as, which the agent reads as each
// comment with the lines around the one it's on.
export type ReviewAttachment = Extract<
  NonNullable<SendOptions["attachments"]>[number],
  { type: "review" }
>;

type ReviewContext = ReviewAttachment["comments"][number]["context"];

type ContextLine = ReviewContext["targetLine"];

// How git counts a version's lines in a hunk's header: a count of one isn't written.
function range(sign: string, start: number, count: number): string {
  return count === 1 ? `${sign}${start}` : `${sign}${start},${count}`;
}

// The number in the review of the last line, up to the number, that the version has, or 0 if it has
// none.
function lastUpTo(renumber: (number: number) => number | undefined, number: number): number {
  let each = number;

  while (each >= 1) {
    const kept = renumber(each);

    if (kept !== undefined) {
      return kept;
    }

    each -= 1;
  }

  return 0;
}

// The sign a hunk's header has before each version's range: the review has HEAD as the version it
// goes from, and the worktree as the one it goes to.
const signs = { head: "-", worktree: "+" } as const;

// The version's range in the hunk's header, as git writes it, of the hunk's lines as the review
// numbers them: from the first of them that the version has, and how many it has, or, where it has
// none, after the last line before them that it has. A hunk without lines of the version starts
// after the line before it, and one with lines that the version hasn't starts with one of them.
function rangeOf(version: Version, hunk: Hunk, lines: readonly NumberedLine[], review: Numbering) {
  const kept = lines.flatMap((line) => {
    const number = numbered(line, version, review);

    return number === undefined ? [] : [number];
  });

  const start = review[version].column === "old" ? hunk.oldStart : hunk.newStart;

  return range(signs[version], kept[0] ?? lastUpTo(review[version].number, start), kept.length);
}

// The hunk's header as git writes it, of its lines as the review numbers them, without the line git
// writes after it, as of the function the hunk is in. Where the file's other diff changes nothing,
// it's git's.
function hunkHeader(hunk: Hunk, lines: readonly NumberedLine[], review: Numbering): string {
  return `@@ ${rangeOf("head", hunk, lines, review)} ${rangeOf("worktree", hunk, lines, review)} @@`;
}

const types = { context: "context", removed: "remove", added: "add" } as const;

function contextLine(line: NumberedLine, review: Numbering): ContextLine {
  return {
    oldLineNumber: numbered(line, "head", review) ?? null,
    newLineNumber: numbered(line, "worktree", review) ?? null,
    type: types[line.kind],
    content: line.text,
  };
}

// How many lines around a comment's line the agent reads with it, as Paseo's own diff sends it:
// as many as git shows around a change.
const around = 3;

// Where a comment's line is in one of its file's diffs: the comment, on the lines its lines are in
// the file's versions now, the diff, whether it changes the file, the section of the diff it's in,
// its hunk, or undefined for a run of unchanged lines, and where that comes in the file, the
// section's lines, and the line at its index among them, the index of the first of the comment's
// lines, and how the review numbers the diff's lines.
interface Located {
  target: ReviewComment;
  diff: CommentedFile["diff"];
  changesFile: boolean;
  hunk: Hunk | undefined;
  section: number;
  lines: NumberedLine[];
  at: number;
  line: NumberedLine;
  from: number;
  numbering: Numbering;
}

// Whether the line of the file's diff is the one a comment is kept on, as the review numbers it.
function isLine(file: NumberedFile, line: NumberedLine, on: LineOnSide): boolean {
  return numbered(line, versionOn(on.side), file.numbering) === on.line;
}

// The index among the section's lines of the first of the comment's lines, of a comment on several,
// where the section has it before the line at the index `at`, which the comment's on, and else `at`.
function startIn(
  lines: readonly NumberedLine[],
  at: number,
  { start }: CommentTarget,
  file: NumberedFile,
): number {
  const from = start === undefined ? at : lines.findIndex((line) => isLine(file, line, start));

  return from === -1 ? at : Math.min(from, at);
}

// A part of a diff a comment's line can be in: a hunk, or a run of unchanged lines around them,
// without one, and where it comes in the file: the run before the first hunk, then each hunk, and the
// run after it.
interface Section {
  hunk: Hunk | undefined;
  section: number;
  lines: NumberedLine[];
}

// The diff's hunks, and where it's read with every line of its version, the runs of unchanged lines
// around them.
function sectionsOf({ hunks, contents = [] }: ReadDiff): Section[] {
  const { before, after } = unchangedLines({ hunks, contents });

  return [
    ...hunks.map((hunk, index) => ({ hunk, section: 2 * index + 1, lines: numberLines(hunk) })),
    ...[before, ...after].map((lines, index) => ({ hunk: undefined, section: 2 * index, lines })),
  ];
}

// A file's diff as read now, and how the review numbers its lines, by what it was read with.
interface ReviewedDiff {
  diff: CommentedFile["diff"];
  read: ReadDiff;
  file: NumberedFile;
}

// Where the comment's line is in the file's diff, as the review numbers it, if the diff has it.
function locate({ diff, read, file }: ReviewedDiff, target: ReviewComment): Located | undefined {
  for (const { lines, ...section } of sectionsOf(read)) {
    const at = lines.findIndex((line) => isLine(file, line, target));
    const line = lines[at];

    if (line !== undefined) {
      return {
        target,
        diff,
        changesFile: read.kind !== "unchanged",
        ...section,
        lines,
        at,
        line,
        from: startIn(lines, at, target, file),
        numbering: file.numbering,
      };
    }
  }

  return undefined;
}

// The hunk of the lines of a run of unchanged lines sent with a comment, as git writes a hunk of
// them. Where it starts in each version is never read: the comment's line, which both of the
// review's versions have, or else the file's other diff would change it and have it sent from its
// hunk, is among them.
// Stryker disable next-line ObjectLiteral,ArrayDeclaration: never read, as said above.
const unchangedHunk: Hunk = { oldStart: 0, newStart: 0, lines: [] };

// The comment's line and those around it in its section, as the review the agent reads has them,
// from before the first of its lines, for a comment on several, with the header of its hunk, or of
// those lines, of a run of unchanged lines.
function contextOf({ hunk, lines, at, line, from, numbering }: Located): ReviewContext {
  const sent = lines.slice(Math.max(0, from - around), at + around + 1);

  return {
    hunkHeader:
      hunk === undefined
        ? hunkHeader(unchangedHunk, sent, numbering)
        : hunkHeader(hunk, lines, numbering),
    targetLine: contextLine(line, numbering),
    lines: sent.map((each) => contextLine(each, numbering)),
  };
}

// What a comment sent says: for a comment on several lines, which they are first, since the agent
// reads it as on the last of them, the one marked among the lines around it.
function sentBody(comment: ReviewComment): string {
  const lines = rangeLabel(comment);

  return lines === undefined ? comment.body : `${lines}: ${comment.body}`;
}

// Why a comment pending isn't sent: its line is in neither of its file's diffs, as they are now, or
// one of them can't be read, or was read of other lines of the index than the other each time.
export type Unsent = "gone" | "unread";

// A diff of a file comments are on, as read now: its hunks, what the review numbers their lines by,
// unless it was read of other lines of the index than the other, and where it's read with them,
// every line of the version it goes to, and what kind of diff it is.
type ReadDiff = Pick<Diff, "hunks" | "review" | "kind"> & Partial<Pick<Diff, "contents">>;

// The diff of a file comments are on, as read now, or undefined where it can't be read.
type DiffOf = (file: CommentedFile) => ReadDiff | undefined;

type SentComment = ReviewAttachment["comments"][number];

// Where a pending comment's line is in its file's diffs, if one has it, and what the review sends of
// the comment, or why it doesn't.
type Placement = { located: undefined; unsent: Unsent } | { located: Located; sent: SentComment };

// The file's diff as read now, and how the review numbers its lines, unless it can't be read, or was
// read without what numbers them.
function reviewedIn(
  diffOf: DiffOf,
  diff: CommentedFile["diff"],
  path: string,
): ReviewedDiff | undefined {
  const read = diffOf({ diff, path });

  if (read === undefined) {
    return undefined;
  }

  const file = reviewedFile({ diff, path }, read);

  return file === undefined ? undefined : { diff, read, file };
}

// A file's diffs as read now: the unstaged one and the staged one, and how the review numbers their
// lines, unless either can't be read, or was read without what numbers them, and the file's versions,
// as they have them.
interface FileRead {
  unstaged: ReviewedDiff | undefined;
  staged: ReviewedDiff | undefined;
  versions: Versions | undefined;
}

function fileRead(diffOf: DiffOf, path: string): FileRead {
  return {
    unstaged: reviewedIn(diffOf, "unstaged", path),
    staged: reviewedIn(diffOf, "staged", path),
    versions: versionsOf(diffOf({ diff: "unstaged", path }), diffOf({ diff: "staged", path })),
  };
}

// Where the comment's line is in the diffs of its file, the unstaged one's or else the staged one's,
// but one that changes the line before one that has it unchanged, and one that changes the file, as
// git status lists it on its side, before one without changes, which has the line only for the
// review to read, its lines placed on those their lines are in its file's versions now, and what the
// review sends of it.
function placementOf(comment: ReviewComment, { unstaged, staged, versions }: FileRead): Placement {
  if (unstaged === undefined || staged === undefined) {
    return { located: undefined, unsent: "unread" };
  }

  const target = placedIn(comment, versions);

  const found =
    target === undefined
      ? []
      : [unstaged, staged].flatMap((reviewed) => locate(reviewed, target) ?? []);

  const located =
    found.find(({ line }) => line.kind !== "context") ??
    found.find(({ changesFile }) => changesFile) ??
    found[0];

  return located === undefined
    ? { located, unsent: "gone" }
    : {
        located,
        sent: {
          filePath: comment.path,
          side: located.target.side,
          lineNumber: located.target.line,
          body: sentBody(located.target),
          context: contextOf(located),
        },
      };
}

// A comment pending, and where its line is in its file's diffs.
export interface PlacedComment {
  comment: ReviewComment;
  placement: Placement;
}

// Where a comment comes among those on its file, by where its line is: by the diff that has it, the
// unstaged one before the staged one, its hunk there, or the run of unchanged lines, and its place
// in that, or after all of those where neither diff has it, or they can't be read.
type Order = readonly [number, number, number];

const diffOrder = { unstaged: 0, staged: 1 };

function orderOf({ located }: Placement): Order {
  return located === undefined ? [2, 0, 0] : [diffOrder[located.diff], located.section, located.at];
}

function byOrder([diff, hunk, at]: Order, [otherDiff, otherHunk, otherAt]: Order): number {
  if (diff !== otherDiff) {
    return diff - otherDiff;
  }

  return hunk === otherHunk ? at - otherAt : hunk - otherHunk;
}

// Each by path.
function byPath(path: string, other: string): number {
  // Stryker disable next-line EqualityOperator: no two files listed have the same path.
  return path < other ? -1 : 1;
}

// The comments pending, by the file each is on, with where each one's line is in the file's diffs,
// as read now, its lines placed on those their lines are in its file's versions now: each file by
// path, and each file's comments in the order of their lines in its unstaged diff and then its staged
// one, comments on one line in the order they were made, and after them those on lines neither diff
// has, or whose diffs can't be read, in the order they were made.
export function placedByFile(
  comments: readonly ReviewComment[],
  diffOf: DiffOf,
): [string, PlacedComment[]][] {
  const paths = [...new Set(comments.map(({ path }) => path))].toSorted(byPath);

  return paths.map((path): [string, PlacedComment[]] => {
    const read = fileRead(diffOf, path);

    const placings = comments.flatMap((comment) => {
      if (comment.path !== path) {
        return [];
      }

      const placement = placementOf(comment, read);

      return [{ placed: { comment, placement }, order: orderOf(placement) }];
    });

    return [
      path,
      placings
        .toSorted(({ order }, { order: other }) => byOrder(order, other))
        .map(({ placed }) => placed),
    ];
  });
}

// What a review sends: an attachment of the comments it sends, if any, those comments, and why each
// of the others isn't sent.
export interface Reviewed {
  attachment: ReviewAttachment | undefined;
  sent: ReviewComment[];
  unsent: Unsent[];
}

// What reviewing the worktree in the directory sends of the comments, as Paseo's own diff sends a
// review of its uncommitted changes, by the diffs of the files they're on, as they are now, each
// comment's lines placed on those their lines are in its file's versions now: the comments on lines
// it has, with the lines around them, in the order the review lists them, and why each of the others
// isn't sent. No attachment where it has none of them.
export function reviewOf(
  directory: string,
  comments: readonly ReviewComment[],
  diffOf: DiffOf,
): Reviewed {
  const placed = placedByFile(comments, diffOf).flatMap(([, onFile]) => onFile);

  const reviewed = placed.flatMap(({ comment, placement }) =>
    "sent" in placement ? [{ comment, sent: placement.sent }] : [],
  );

  return {
    attachment:
      reviewed.length === 0
        ? undefined
        : {
            type: "review",
            mimeType: "application/paseo-review",
            cwd: directory,
            mode: "uncommitted",
            baseRef: null,
            comments: reviewed.map(({ sent }) => sent),
          },
    sent: reviewed.map(({ comment }) => comment),
    unsent: placed.flatMap(({ placement }) => ("unsent" in placement ? [placement.unsent] : [])),
  };
}

// Both diffs of each of the files at the paths, once each.
export function bothDiffs(paths: readonly string[]): CommentedFile[] {
  return [...new Set(paths)].flatMap((path): CommentedFile[] => [
    { diff: "unstaged", path },
    { diff: "staged", path },
  ]);
}

// The diffs a review of the comments reads: both of each file they're on, once each, as either may
// have a comment's line, and each numbers the other's lines.
export function reviewedDiffs(comments: readonly ReviewComment[]): CommentedFile[] {
  return bothDiffs(comments.map(({ path }) => path));
}
