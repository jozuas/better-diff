import type { AtBar, NumberedLine, RunShown, Unchanged } from "./lines";
import { kinshipOf, knownAs } from "./same-hunks";
import type { HunkAt, KnownHunks } from "./same-hunks";
import { hunkId, unchangedLineId } from "./selection";

// Lines of a run of unchanged ones, one after another, by how many of the run's come after each: from
// the last of them, which `from` do, up to the one that `to` do, which isn't one of them. Counted from
// the run's end, they stay the same lines as it gets others at its start, as once the hunk there is
// staged.
export interface Stretch {
  from: number;
  to: number;
}

// All of a run's lines, however many it gets.
const everyLine: Stretch = { from: 0, to: Infinity };

// Which of a file's unchanged lines show: all of them, as while the entire file does, and else those
// open of the run above each hunk, after the hunk before it, if any, and of the one after the last hunk.
export interface ShownRuns {
  entire: boolean;
  runs: readonly (readonly Stretch[])[];
  after: readonly Stretch[];
}

// A diff's hunks, what each is known by, and what's shown of the runs of unchanged lines around them,
// as carried over from those the diff had before.
export interface Carried<Hunks extends readonly HunkAt[]> {
  hunks: Hunks;
  known: KnownHunks;
  shown: ShownRuns;
}

// What's carried over to the first hunks a diff has, whose names all start with the prefix.
export function nothingCarried(prefix: string): Carried<never[]> {
  return {
    hunks: [],
    known: { prefix, count: 0, hunks: [], gone: new Map() },
    shown: { entire: false, runs: [], after: [] },
  };
}

// What's carried over to the hunks, or as it is while those are the hunks it was carried over to last,
// so that what's rendered with it isn't rendered again. Each hunk's run is as open as that of the hunk
// it was, so it stays open as other hunks are staged or discarded, or lines are added or removed above
// it, and the run after the last hunk stays as it was.
export function carriedOver<Hunks extends readonly HunkAt[]>(
  carried: Carried<Hunks>,
  hunks: Hunks,
): Carried<Hunks> {
  if (carried.hunks === hunks) {
    return carried;
  }

  const { known, shown } = carried;
  const kinship = kinshipOf(carried.hunks, hunks);

  return {
    hunks,
    known: knownAs(known, kinship),
    shown: {
      entire: shown.entire,
      runs: kinship.origins.map((origin) => (origin && shown.runs[origin.index]) ?? []),
      after: shown.after,
    },
  };
}

// Shows the lines of the run above the hunk at the index, too, or of the one after the last hunk, at
// the index after the hunks', or all of the run's.
export function openedAbove(
  shown: ShownRuns,
  index: number,
  lines: Stretch = everyLine,
): ShownRuns {
  return {
    entire: shown.entire,
    runs: shown.runs.map((open, at) => (at === index ? [...open, lines] : open)),
    after: index === shown.runs.length ? [...shown.after, lines] : shown.after,
  };
}

// Hides the run above the hunk at the index, or the one after the last hunk, at the index after the
// hunks'. While the entire file shows, the other runs stay shown.
export function closedAbove(shown: ShownRuns, index: number): ShownRuns {
  function stillOpen(at: number, open: readonly Stretch[]): readonly Stretch[] {
    if (at === index) {
      return [];
    }

    return shown.entire ? [everyLine] : open;
  }

  return {
    entire: false,
    runs: shown.runs.map((open, at) => stillOpen(at, open)),
    after: stillOpen(shown.runs.length, shown.after),
  };
}

// Shows the entire file, or while it shows, none of the unchanged lines.
export function toggledEntire(shown: ShownRuns): ShownRuns {
  return {
    entire: !shown.entire,
    runs: shown.entire ? shown.runs.map(() => []) : shown.runs,
    after: shown.entire ? [] : shown.after,
  };
}

// What a bar does with the unchanged lines it's for, by how they show.
const actions = { hidden: "open", open: "close" } as const;

// What showing or hiding the `unchanged` lines the bar of a hunk, or at the end of the diff, is for
// does, by how they show, and nothing where there are none.
export function unchangedAction(unchanged: number, shown: RunShown): "open" | "close" | undefined {
  return unchanged === 0 ? undefined : actions[shown];
}

// Whether any of the file's unchanged lines show.
export function showsAny(shown: ShownRuns): boolean {
  return shown.entire || [shown.after, ...shown.runs].flat().length > 0;
}

// The read of the entire file to show, if any, while some of its unchanged lines are asked for: one
// of the version of the diff shown, or once one shows, the one read last, so that a read again
// after the file changes doesn't hide them until it's done. A read kept from before the file
// changed while none were asked for doesn't show, nor do its hunks, which the diff may no longer
// have.
export function entireShown<Read extends { version: string }>(
  read: Read | undefined,
  version: string,
  showing: boolean,
): Read | undefined {
  return showing || read?.version === version ? read : undefined;
}

// How many unchanged lines show either side of those commented on, as a hunk has of its changes.
const eitherSide = 3;

// Those of a run's unchanged lines that show whatever's open, by index: those commented on, with those
// either side of them, by how many lines what shows under each is on, up to it.
function keptShown(
  lines: readonly NumberedLine[],
  commented: (line: NumberedLine) => number,
): ReadonlySet<number> {
  return new Set(
    lines.flatMap((line, index) => {
      const on = commented(line);
      const first = index + 1 - on - eitherSide;

      return on === 0 ? [] : Array.from({ length: on + 2 * eitherSide }, (_, at) => first + at);
    }),
  );
}

// Lines of a run of unchanged ones that are left out, one after another: how many, and what opening them
// has open, which is up to others left out, so that a line commented on between two that are open stays
// once nothing's on it.
interface Fold {
  count: number;
  opens: Stretch;
}

// Lines left out over one of their run that shows: that line, with its index among those that show, and
// the run's index, that of the one before the first hunk at 0, and of the one after the hunk at an index
// at the next.
export interface FoldOver extends Fold {
  run: number;
  index: number;
  line: NumberedLine;
}

// What a run of unchanged lines shows: those of its lines that show, those left out over others, and at
// its end, if any are there, how many of those that show hiding it leaves out, all but those kept shown
// for a line commented on, and the last of those kept, if any are.
export interface RunLines {
  lines: NumberedLine[];
  over: FoldOver[];
  last: Fold | undefined;
  hides: number;
  lastKept: NumberedLine | undefined;
}

// What a run without any lines shows, as each does until the entire file's read, the same each time, so
// that what's rendered with it isn't rendered again.
export const emptyRun: RunLines = {
  lines: [],
  over: [],
  last: undefined,
  hides: 0,
  lastKept: undefined,
};

// The index of each that's so, of those one after another, the first or the last of them, as `beside`
// has the one before or after an index.
function edges(shows: readonly boolean[], beside: -1 | 1): number[] {
  return shows.flatMap((isShown, index) =>
    isShown || shows[index + beside] === false ? [] : [index],
  );
}

// Those of a run's lines left out, by whether each shows, each with the index of the line after them.
function foldsOf(shows: readonly boolean[]): (Fold & { end: number })[] {
  const total = shows.length;
  const starts = edges(shows, -1);
  const ends = edges(shows, 1).map((last) => last + 1);

  return ends.map((end, at) => ({
    end,
    count: end - (starts[at] ?? 0),
    opens: {
      from: total - (starts[at + 1] ?? total),
      to: total - (ends[at - 1] ?? Number.NEGATIVE_INFINITY),
    },
  }));
}

// What each of the runs of unchanged lines around the hunks shows, from the one before the first: those
// of its lines that are open, or all of them while the entire file shows, and those commented on, as
// `commented` says how many lines what shows under one is on, up to it, or none, with those either side
// of them.
export function runsShown(
  { before, after }: Unchanged,
  shown: ShownRuns,
  commented: (line: NumberedLine) => number,
): RunLines[] {
  return [before, ...after].map((lines, run) => {
    const kept = keptShown(lines, commented);
    const open = shown.entire ? [everyLine] : (shown.runs[run] ?? shown.after);

    function shows(index: number): boolean {
      const linesAfter = lines.length - 1 - index;

      return kept.has(index) || open.some(({ from, to }) => linesAfter >= from && linesAfter < to);
    }

    const folds = foldsOf(lines.map((_, index) => shows(index)));
    const showing = folds.length === 0 ? lines : lines.filter((_, index) => shows(index));

    return {
      lines: showing,
      over: folds.flatMap(({ end, count, opens }) => {
        const line = lines[end];

        return line === undefined
          ? []
          : [{ run, count, opens, index: showing.indexOf(line), line }];
      }),
      last: folds.find(({ end }) => end === lines.length),
      hides: lines.filter((_, index) => shows(index) && !kept.has(index)).length,
      lastKept: lines.findLast((_, index) => kept.has(index)),
    };
  });
}

// The lines of the runs that show.
export function linesShown([first, ...others]: readonly RunLines[]): Unchanged {
  return { before: first?.lines ?? [], after: others.map(({ lines }) => lines) };
}

// What the bar at a run's end is for: the lines left out there, or where there are none, those that
// hiding the run leaves out.
export function atBar({ last, hides }: RunLines): AtBar {
  return last === undefined
    ? { unchanged: hides, shown: "open" }
    : { unchanged: last.count, shown: "hidden" };
}

// What the bar at the end of a diff is for, by what its runs of unchanged lines show. Undefined for a
// diff without hunks that shows none of its lines, which has no such bar.
export function atEnd(runs: readonly RunLines[]): AtBar | undefined {
  const last = runs.at(-1);

  return last === undefined || (runs.length === 1 && last.lines.length === 0)
    ? undefined
    : atBar(last);
}

// The id of what a file's diff at the container shows over what hides and shows the unchanged lines at its
// end, whichever it does: the last of those that show all the same, or else the last of its hunks, by
// what its runs of unchanged lines show, once that's known.
export function idOverEnd(container: string, hunks: number, runs: readonly RunLines[]): string {
  const lastKept = runs.at(-1)?.lastKept;

  return lastKept === undefined
    ? hunkId(container, hunks - 1)
    : unchangedLineId(container, lastKept);
}

// The first of the unchanged lines that show above the hunk at the index, if any do.
export function firstShownAbove(unchanged: Unchanged, index: number): NumberedLine | undefined {
  return (index === 0 ? unchanged.before : unchanged.after[index - 1])?.[0];
}

// Where a run of unchanged lines just shown above a hunk is in the view, from the view's top: the
// top of its first line, unless that isn't rendered, and of the hunk's bar, under its last line,
// where the bar is while it isn't stuck at the top. `ceiling` is how far down the bars stuck at the
// view's top reach, and `middle` the view's middle.
export interface RunInView {
  first: number | undefined;
  bar: number;
  ceiling: number;
  middle: number;
}

// How far up to scroll the view to show a run of unchanged lines just shown above a hunk, which the
// hunk stayed in place for: none while any of its lines are in sight, and else as far as shows
// them all, or as keeps the hunk's bar no lower than the view's middle.
export function upToShow({ first, bar, ceiling, middle }: RunInView): number {
  if (bar > ceiling) {
    return 0;
  }

  return Math.max(0, Math.min(ceiling - (first ?? Number.NEGATIVE_INFINITY), middle - bar));
}
