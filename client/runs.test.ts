import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { NumberedLine } from "./lines";
import {
  carriedOver,
  closedAbove,
  firstShownAbove,
  linesShown,
  nothingCarried,
  openedAbove,
  runsShown,
  showsAny,
  toggledEntire,
  unchangedAction,
} from "./runs";
import type { ShownRuns, Stretch } from "./runs";
import type { HunkAt } from "./same-hunks";

type Version = "oldStart" | "newStart";

// All of a run's lines, as opening it has them open.
const whole: Stretch = { from: 0, to: Infinity };

// Which lines of a run are open: none, all, or a stretch of them.
const openLines: fc.Arbitrary<Stretch[]> = fc.oneof(
  fc.constant<Stretch[]>([]),
  fc.constant<Stretch[]>([whole]),
  fc
    .tuple(fc.nat(9), fc.integer({ min: 1, max: 9 }))
    .map(([from, count]) => [{ from, to: from + count }]),
);

// A hunk, by where it starts, which has no lines, and which lines are open of the run above it.
interface Run {
  hunk: HunkAt;
  open: Stretch[];
}

function hunkAt(oldStart: number, newStart: number): HunkAt {
  return { oldStart, newStart, lines: [] };
}

// Hunks, each starting further on than the one before in each version, each with which lines are open of
// the run of unchanged ones above it.
const runs = fc
  .array(
    fc.record({
      oldStep: fc.integer({ min: 1, max: 40 }),
      newStep: fc.integer({ min: 1, max: 40 }),
      open: openLines,
    }),
    { maxLength: 8 },
  )
  .map((steps) => {
    let oldStart = 0;
    let newStart = 0;

    return steps.map(({ oldStep, newStep, open }): Run => {
      oldStart += oldStep;
      newStart += newStep;

      return { hunk: hunkAt(oldStart, newStart), open };
    });
  });

function hunksOf(shown: readonly Run[]): HunkAt[] {
  return shown.map(({ hunk }) => hunk);
}

function openOf(shown: readonly Run[]): Stretch[][] {
  return shown.map(({ open }) => open);
}

function movedBy({ hunk, open }: Run, version: Version, shift: number): Run {
  const { oldStart, newStart } = hunk;

  return {
    hunk:
      version === "oldStart"
        ? hunkAt(oldStart + shift, newStart)
        : hunkAt(oldStart, newStart + shift),
    open,
  };
}

function increasing(starts: readonly number[]): boolean {
  return starts.every((start, index) => start > (starts[index - 1] ?? 0));
}

// Hunks as they were, and as they are once one of them, if any, is gone, as once it's staged or
// discarded, and those from some index on have moved in one version, but not to where any hunk
// started in it before, as once lines are added or removed above them.
const changed = fc
  .record({
    before: runs,
    version: fc.constantFrom<Version>("oldStart", "newStart"),
    removing: fc.option(fc.nat()),
    from: fc.nat(),
    shift: fc.integer({ min: -60, max: 60 }),
  })
  .map(({ before, version, removing, from, shift }) => {
    const removed = removing === null || before.length === 0 ? undefined : removing % before.length;

    const kept = before.filter((_, index) => index !== removed);
    const start = from % (kept.length + 1);
    const starts = new Set(before.map(({ hunk }) => hunk[version]));

    const after = kept.map((run, index) => (index < start ? run : movedBy(run, version, shift)));
    const moved = shift === 0 ? [] : after.slice(start);

    return {
      before,
      after,
      fits: increasing(after.map(({ hunk }) => hunk[version])),
      moved,
      starts,
      version,
    };
  })
  .filter(
    ({ fits, moved, starts, version }) =>
      fits && moved.every(({ hunk }) => !starts.has(hunk[version])),
  );

// What's shown of the runs above the hunks once they're those, of what was shown above those before.
function shownAbove(
  before: readonly HunkAt[],
  shown: ShownRuns,
  hunks: readonly HunkAt[],
): ShownRuns {
  const first = carriedOver<readonly HunkAt[]>(nothingCarried("a"), before);

  return carriedOver({ ...first, shown }, hunks).shown;
}

test("a hunk's run of unchanged lines stays as open as it was, and the others' closed, as another hunk goes and those after it move in one version, and the run after the last hunk stays as it was", () => {
  fc.assert(
    fc.property(changed, openLines, ({ before, after }, end) => {
      const shown = { entire: false, runs: openOf(before), after: end };

      expect(shownAbove(hunksOf(before), shown, hunksOf(after))).toStrictEqual({
        entire: false,
        runs: openOf(after),
        after: end,
      });
    }),
  );
});

test("a hunk that wasn't there before has its run of unchanged lines closed", () => {
  const shown = { entire: false, runs: [[whole], [whole]], after: [] };

  const now = shownAbove([hunkAt(10, 10), hunkAt(50, 50)], shown, [
    hunkAt(10, 10),
    hunkAt(30, 30),
    hunkAt(50, 52),
  ]);

  expect(now.runs).toStrictEqual([[whole], [], [whole]]);
});

test("the entire file stays shown as the hunks change", () => {
  fc.assert(
    fc.property(runs, runs, (before, after) => {
      const shown = { entire: true, runs: openOf(before), after: [] };

      expect(shownAbove(hunksOf(before), shown, hunksOf(after)).entire).toBe(true);
    }),
  );
});

const noneShown = nothingCarried("a").shown;

const closed = shownAbove([], noneShown, [hunkAt(10, 10), hunkAt(50, 50), hunkAt(90, 90)]);

function lines(count: number, first: number): NumberedLine[] {
  return Array.from({ length: count }, (_, at) => ({
    kind: "context",
    text: `line ${first + at}`,
    newline: true,
    runs: [],
    oldNumber: first + at,
    newNumber: first + at,
  }));
}

// The runs of unchanged lines around the three hunks.
const unchanged = { before: lines(9, 1), after: [lines(33, 17), lines(33, 57), lines(20, 97)] };
const everyRun = [unchanged.before, ...unchanged.after];

// Which of the runs show, all of their lines or none, with nothing on any of them.
function showing(shown: ShownRuns): boolean[] {
  return runsShown(unchanged, shown, () => 0).map((run, index) => {
    expect([[], everyRun[index]]).toContainEqual(run.lines);

    return run.lines.length > 0;
  });
}

test("no run of unchanged lines shows at first", () => {
  expect(showing(closed)).toStrictEqual([false, false, false, false]);
  expect(showsAny(closed)).toBe(false);
  expect(showsAny(noneShown)).toBe(false);
});

test("opening the run of unchanged lines above a hunk shows it, and leaves the others as they were", () => {
  const opened = openedAbove(closed, 1);

  expect(showing(opened)).toStrictEqual([false, true, false, false]);
  expect(showing(openedAbove(opened, 2))).toStrictEqual([false, true, true, false]);
  expect(openedAbove({ ...closed, entire: true }, 1).entire).toBe(true);
  expect(showsAny(opened)).toBe(true);
});

test("opening the run of unchanged lines after the last hunk shows it, and leaves the others as they were, and it stays shown as another is opened", () => {
  const opened = openedAbove(closed, 3);

  expect(opened.runs).toStrictEqual(closed.runs);
  expect(showing(opened)).toStrictEqual([false, false, false, true]);
  expect(showsAny(opened)).toBe(true);
  expect(showing(openedAbove(opened, 1))).toStrictEqual([false, true, false, true]);
});

test("showing the entire file shows every run of unchanged lines, those after the last hunk too, and leaves those opened as they were", () => {
  const opened = openedAbove(openedAbove(closed, 1), 3);
  const entire = toggledEntire(opened);

  expect(entire).toStrictEqual({ ...opened, entire: true });
  expect(showing(entire)).toStrictEqual([true, true, true, true]);
  expect(showsAny(entire)).toBe(true);
  expect(showsAny(toggledEntire(noneShown))).toBe(true);
});

test("showing only the hunks again closes every run of unchanged lines, those opened before the entire file showed too", () => {
  const hunks = toggledEntire(toggledEntire(openedAbove(openedAbove(closed, 1), 3)));

  expect(hunks).toStrictEqual(closed);
  expect(showsAny(hunks)).toBe(false);
});

// Runs of unchanged lines above hunks, with which of their lines are open, and of the run after the
// last hunk's, and the index of one of the runs, that one's after the hunks'.
const runAt = fc
  .tuple(runs.map(openOf), openLines)
  .chain(([hunks, after]) =>
    fc.tuple(fc.constant(hunks), fc.constant(after), fc.nat({ max: hunks.length })),
  );

// The lines open of each of the runs above the hunks, and of the one after the last.
function openIn(shown: ShownRuns): (readonly Stretch[])[] {
  return [...shown.runs, shown.after];
}

test("hiding the run of unchanged lines above a hunk, or after the last, hides only it, and hiding one just shown leaves the file as it was", () => {
  fc.assert(
    fc.property(runAt, ([hunks, after, index]) => {
      const shown = { entire: false, runs: hunks, after };
      const hidden = closedAbove(shown, index);

      expect(hidden.entire).toBe(false);
      expect(openIn(hidden)).toStrictEqual(openIn(shown).with(index, []));
      expect(closedAbove(openedAbove(hidden, index), index)).toStrictEqual(hidden);
    }),
  );
});

test("hiding the run of unchanged lines above a hunk, or after the last, while the entire file shows leaves the other runs shown", () => {
  fc.assert(
    fc.property(runAt, ([hunks, after, index]) => {
      const hidden = closedAbove({ entire: true, runs: hunks, after }, index);

      expect(hidden.entire).toBe(false);
      expect(openIn(hidden)).toStrictEqual([...hunks, "after"].map(() => [whole]).with(index, []));
    }),
  );
});

test("the unchanged lines that show are the runs above the hunks, and the one after the last, that are open, and all of them while the entire file shows", () => {
  function shownFor(shown: ShownRuns) {
    return linesShown(runsShown(unchanged, shown, () => 0));
  }

  expect(shownFor(closed)).toStrictEqual({ before: [], after: [[], [], []] });
  expect(shownFor(openedAbove(closed, 0))).toStrictEqual({
    before: unchanged.before,
    after: [[], [], []],
  });

  expect(shownFor(openedAbove(closed, 2))).toStrictEqual({
    before: [],
    after: [[], unchanged.after[1], []],
  });

  expect(shownFor(toggledEntire(closed))).toStrictEqual(unchanged);
});

test("the lines of a run that shows whole are the same ones each time, and there are none until the runs are known", () => {
  const [before] = runsShown(unchanged, toggledEntire(closed), () => 0);

  expect(before?.lines).toBe(unchanged.before);
  expect(linesShown([])).toStrictEqual({ before: [], after: [] });
});

test("the first of the unchanged lines that show above a hunk is the first before the first hunk, or after the hunk before it, and none while none show", () => {
  const [before, between, after] = everyRun;

  expect(firstShownAbove(unchanged, 0)).toBe(before?.[0]);
  expect(firstShownAbove(unchanged, 1)).toBe(between?.[0]);
  expect(firstShownAbove(unchanged, 2)).toBe(after?.[0]);
  expect(firstShownAbove({ before: [], after: [[], lines(1, 1)] }, 1)).toBeUndefined();
  expect(firstShownAbove(unchanged, 4)).toBeUndefined();
});

test.each([
  [27, "hidden", "open"],
  [1, "hidden", "open"],
  [27, "open", "close"],
  [1, "open", "close"],
  [0, "hidden", undefined],
  [0, "open", undefined],
] as const)(
  "with %i unchanged lines for a bar, %s, showing or hiding them does %j",
  (count, shown, action) => {
    expect(unchangedAction(count, shown)).toBe(action);
  },
);
