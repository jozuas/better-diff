import type { LineMap } from "../shared/diff";
import type { LineOnSide, Version } from "../shared/placing";
import type { MergeBase } from "../shared/review";
import { betweenKept } from "../shared/versions";
import type { Between } from "../shared/versions";
import { localLines } from "./local-files";
import type { NumberedFile } from "./numbering";
import { anchorAt } from "./version-lines";
import type { Lines } from "./version-lines";

// A version of a file here: how a comment on a line of it is kept, its lines, where they're known, and
// how the diffs to it, in turn, number the lines of a commit GitHub has, each where it does.
export interface LocalVersion {
  on: Omit<LineOnSide, "line">;
  lines: Lines | null | undefined;
  diffs: readonly (LineMap | undefined)[];
}

// Where the version has the commit's line, or what's between the lines either side of it, where it
// doesn't, if that's known.
export function betweenIn({ diffs }: LocalVersion, line: number): Between | undefined {
  let between: Between = { before: line, after: line };

  for (const hunks of diffs) {
    if (hunks === undefined) {
      return undefined;
    }

    between = betweenKept(hunks, between);
  }

  return between;
}

// A file of a commit GitHub has, as it is here: its path, whether HEAD, the uncommitted changes or the
// merge base has it, and its versions, in the order a thread's shown in them.
export interface FileHere {
  path: string;
  isHere: boolean;
  versions: Record<Version, LocalVersion>;
}

// The lines files have in HEAD, and in the merge base, or in HEAD where there's none, by their paths
// there.
interface KnownLines {
  inHead: ReadonlyMap<string, Lines | null>;
  inBase: ReadonlyMap<string, Lines | null>;
}

export function fileHere(
  { review, headPath, changes, basePath }: NumberedFile,
  { inHead, inBase }: KnownLines,
  base: MergeBase | null,
): FileHere {
  const { path, toHead = [], staged, unstaged, toBase } = review;
  const { head, worktree } = localLines(review, changes, inHead.get(headPath));
  const ofBase = inBase.get(basePath);

  return {
    path,
    isHere:
      inHead.has(headPath) ||
      ofBase !== undefined ||
      changes.staged !== undefined ||
      changes.unstaged !== undefined,
    versions: {
      worktree: { on: { side: "new" }, lines: worktree, diffs: [toHead, staged, unstaged] },
      head: { on: { side: "old" }, lines: head, diffs: [toHead] },
      // Without a merge base, no diff goes to it, so it has none of the commit's lines.
      mergeBase: {
        on: { side: "old", ...(base && { base }) },
        lines: ofBase,
        diffs: [toBase?.lines],
      },
    },
  };
}

// The line the version has at the number, as a comment on it there is kept, with what tells it apart, if
// it has one.
export function lineAt(version: LocalVersion, line: number): LineOnSide | undefined {
  const anchor = anchorAt(version.lines, line);

  return anchor && { ...version.on, line, anchor };
}

// The number of the line, if it's at one, or else 0, which none is at.
export function keptAt(between: Between | undefined): number {
  return between !== undefined && between.before === between.after ? between.before : 0;
}

// Which of the commit's lines that are between the same two of the version's as the line it's one of, 1
// the first: found by halving, as a file of many lines can be removed whole.
export function nthBetween(version: LocalVersion, between: Between, line: number): number {
  let last = 0;
  let nth = line;

  while (nth - last > 1) {
    const middle = Math.floor((last + nth) / 2);
    const { before, after } = betweenIn(version, middle) ?? between;

    if (before === between.before && after > before) {
      nth = middle;
    } else {
      last = middle;
    }
  }

  return line - last;
}

// Where a line of the commit is in a version of its file: at one of its lines, or between two, and the
// line, if the version has it.
export interface LineHere {
  version: LocalVersion;
  between: Between | undefined;
  line: LineOnSide | undefined;
}

export type LinesHere = Record<Version, LineHere>;

function lineHere(version: LocalVersion, line: number): LineHere {
  const between = betweenIn(version, line);

  return { version, between, line: lineAt(version, keptAt(between)) };
}

export function linesHere({ versions }: FileHere, line: number): LinesHere {
  return {
    worktree: lineHere(versions.worktree, line),
    head: lineHere(versions.head, line),
    mergeBase: lineHere(versions.mergeBase, line),
  };
}
