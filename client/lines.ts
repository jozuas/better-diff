import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";

type Diff = RpcOutput<typeof diffRpc>;

type Hunk = Diff["hunks"][number];

// A line with its numbers in the old version of the file and the new one. A removed line has no new
// number, and an added line no old one.
export interface NumberedLine extends Readonly<Hunk["lines"][number]> {
  oldNumber: number | undefined;
  newNumber: number | undefined;
}

export function numberLines({ oldStart, newStart, lines }: Hunk): NumberedLine[] {
  let oldNumber = oldStart;
  let newNumber = newStart;
  const numbered: NumberedLine[] = [];

  for (const line of lines) {
    numbered.push({
      ...line,
      oldNumber: line.kind === "added" ? undefined : oldNumber,
      newNumber: line.kind === "removed" ? undefined : newNumber,
    });

    if (line.kind !== "added") {
      oldNumber += 1;
    }

    if (line.kind !== "removed") {
      newNumber += 1;
    }
  }

  return numbered;
}

// What tells each of the lines apart from the others they're shown with, the same as lines are added or
// removed elsewhere, as by an agent's changes: an unchanged or removed one's number in the old version,
// from the one given, so that a hunk's are the same as others above it are staged, and for an added
// one, that of the last of those before it, and how many are added from there up to it.
export function lineKeys(lines: readonly NumberedLine[], from = 0): string[] {
  let last = "";
  let added = 0;

  return lines.map(({ oldNumber }) => {
    if (oldNumber === undefined) {
      added += 1;

      return `${last}+${added}`;
    }

    last = String(oldNumber - from);
    added = 0;

    return last;
  });
}

// A line with its index among the lines it's shown from.
export interface IndexedLine {
  index: number;
  line: NumberedLine;
}

// The removed and added lines of a run of changes between unchanged lines.
export interface Run {
  removed: IndexedLine[];
  added: IndexedLine[];
}

// The lines in order, each unchanged one on its own, and the removed and added lines of each run of
// changes between them together.
export function blocksOf(lines: readonly NumberedLine[]): (IndexedLine | Run)[] {
  const blocks: (IndexedLine | Run)[] = [];
  let run: Run = { removed: [], added: [] };

  function endRun(): void {
    if (run.removed.length + run.added.length > 0) {
      blocks.push(run);
    }

    run = { removed: [], added: [] };
  }

  for (const [index, line] of lines.entries()) {
    if (line.kind === "context") {
      endRun();
      blocks.push({ index, line });
    } else {
      run[line.kind].push({ index, line });
    }
  }

  endRun();

  return blocks;
}

// The lines of each version before a place in the file.
interface Counts {
  old: number;
  new: number;
}

// How many of a version's lines are before a hunk that starts at the line and has `count` of them:
// git starts a hunk without any at the line before it.
function linesBefore(start: number, count: number): number {
  return count > 0 ? start - 1 : start;
}

// The lines of each version before a hunk, and up to its end.
interface Span {
  start: Counts;
  end: Counts;
}

function spanOf({ oldStart, newStart, lines }: Hunk): Span {
  const old = lines.filter(({ kind }) => kind !== "added").length;
  const added = lines.filter(({ kind }) => kind !== "removed").length;
  const start = { old: linesBefore(oldStart, old), new: linesBefore(newStart, added) };

  return { start, end: { old: start.old + old, new: start.new + added } };
}

// The new version's lines after `from` and before the one at the index `to`, which both versions
// have. Each is shown with a newline: git marks a file's last line without one only in a hunk.
function unchanged(lines: Diff["contents"], from: Counts, to: number): NumberedLine[] {
  return numberLines({
    oldStart: from.old + 1,
    newStart: from.new + 1,
    lines: lines
      .slice(from.new, to)
      .map(({ text, runs }) => ({ kind: "context", text, newline: true, runs })),
  });
}

// The lines a text diff's hunks leave out of the file, which neither version changes: those before
// the first hunk, and those after each one, up to the next or the end of the file.
export interface Unchanged {
  before: NumberedLine[];
  after: NumberedLine[][];
}

export function unchangedLines({ hunks, contents }: Pick<Diff, "hunks" | "contents">): Unchanged {
  const spans = hunks.map(spanOf);

  // Where the unchanged lines before the hunk at the index end, or those after the last hunk.
  function upTo(index: number): number {
    return spans[index]?.start.new ?? contents.length;
  }

  return {
    before: unchanged(contents, { old: 0, new: 0 }, upTo(0)),
    after: spans.map(({ end }, index) => unchanged(contents, end, upTo(index + 1))),
  };
}

// Every line of the file's that a diff has, read with every line of the version it goes to: its
// hunks' and the unchanged ones around them.
export function everyLine({
  hunks,
  contents = [],
}: Pick<Diff, "hunks"> & Partial<Pick<Diff, "contents">>): NumberedLine[] {
  const { before, after } = unchangedLines({ hunks, contents });

  return [before, ...after, ...hunks.map(numberLines)].flat();
}

// How the unchanged lines a bar's for show: open, as while the entire file shows, or hidden.
export type RunShown = "open" | "hidden";

// What a bar over a hunk, or at the end of a diff, is for: how many of the unchanged lines above it, and
// how they show.
export interface AtBar {
  unchanged: number;
  shown: RunShown;
}

// What a hunk's bar shows of the file above the hunk: the unchanged lines it's for, after the hunk
// before it, if any, and whether any of the file's lines are above it, shown or not, which a line across
// the bar separates it from.
export interface Above extends AtBar {
  hunk: Hunk;
  separates: boolean;
}

// Each of the hunks with what's above it, by what each one's bar is for, or until that's known, as until
// the entire file's read, all of the unchanged lines there, which don't show.
export function aboveHunks(hunks: readonly Hunk[], bars: readonly AtBar[]): Above[] {
  let end = 0;

  return hunks.map((hunk, index) => {
    const span = spanOf(hunk);
    const gap = span.start.new - end;

    end = span.end.new;

    return {
      hunk,
      unchanged: gap,
      shown: "hidden",
      ...bars[index],
      separates: index > 0 || gap > 0,
    };
  });
}

// What the bar at the end of a file's diff is for, of a new version of `total` lines, or until that's
// known, all of the unchanged lines after the last hunk, which don't show, and none where there are no
// hunks, as a diff without any shows none.
export function belowHunks(hunks: readonly Hunk[], total: number, bar?: AtBar): AtBar {
  const last = hunks.at(-1);

  return (
    bar ?? { unchanged: last === undefined ? 0 : total - spanOf(last).end.new, shown: "hidden" }
  );
}
