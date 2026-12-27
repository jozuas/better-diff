import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { NumberedLine } from "./lines";
import {
  atBar,
  atEnd,
  carriedTo,
  closedAbove,
  emptyRun,
  idOverEnd,
  noneShown,
  openedAbove,
  runsShown,
  showsAny,
} from "./runs";
import type { RunLines, ShownRuns } from "./runs";
import { hunkId, unchangedLineId } from "./selection";

// The unchanged line with the number.
function lineAt(number: number): NumberedLine {
  return {
    kind: "context",
    text: `line ${number}`,
    newline: true,
    runs: [],
    oldNumber: number,
    newNumber: number,
  };
}

// The unchanged lines from the first to the last, by their numbers.
function linesFrom(first: number, last: number): NumberedLine[] {
  return Array.from({ length: last - first + 1 }, (_, at) => lineAt(first + at));
}

// What's commented on: how many lines, by the number of the last of them.
type Commented = ReadonlyMap<number, number>;

const commentedLines = fc
  .array(fc.tuple(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 5 })), {
    maxLength: 4,
  })
  .map((each): Commented => new Map(each));

const nothing: Commented = new Map();

// Every run closed, of a file with a hunk after its first run.
const closed = carriedTo(noneShown, [{ oldStart: 41, newStart: 41 }]);

// What the file's first run shows, of the lines from the first to the last.
function shownOf(
  shown: ShownRuns,
  commented: Commented,
  [first, last]: readonly [number, number] = [1, 40],
): RunLines {
  const [run = emptyRun] = runsShown(
    { before: linesFrom(first, last), after: [[]] },
    shown,
    ({ newNumber }) => commented.get(newNumber ?? 0) ?? 0,
  );

  return run;
}

function numbersOf({ lines }: Pick<RunLines, "lines">): number[] {
  return lines.map(({ newNumber = 0 }) => newNumber);
}

// How many lines are left out over each that shows, with its number, and at the run's end.
function gapsIn(run: RunLines): { count: number; under: number }[] {
  const numbers = numbersOf(run);

  return [...numbers, 41].map((under, index) => ({
    count: under - (numbers[index - 1] ?? 0) - 1,
    under,
  }));
}

// The numbers of the lines near those commented on: no more than three from one.
function near(commented: Commented): number[] {
  const on = [...commented].flatMap(([last, count]) =>
    Array.from({ length: count }, (_, at) => last - at),
  );

  return linesFrom(1, 40).flatMap(({ newNumber = 0 }) =>
    on.some((number) => Math.abs(number - newNumber) <= 3) ? [newNumber] : [],
  );
}

// How the folds of a run are pressed, one after another, each by its index, round those there are.
const presses = fc.array(fc.nat(9), { maxLength: 6 });

// The folds of a run, the one at its end too, and how many lines each leaves out.
function foldsIn({ over, last }: RunLines) {
  return [...over, ...(last === undefined ? [] : [last])];
}

function countsIn(run: RunLines): number[] {
  return foldsIn(run).map(({ count }) => count);
}

// What the run shows once those of its folds are opened.
function opening(commented: Commented, pressed: readonly number[]): ShownRuns {
  let shown = closed;

  for (const press of pressed) {
    const folds = foldsIn(shownOf(shown, commented));
    const fold = folds[press % Math.max(1, folds.length)];

    shown = fold === undefined ? shown : openedAbove(shown, 0, fold.opens);
  }

  return shown;
}

test("of a run of unchanged lines, those commented on show, with three either side, whatever's asked, and else none", () => {
  fc.assert(
    fc.property(commentedLines, (commented) => {
      expect(numbersOf(shownOf(closed, commented))).toStrictEqual(near(commented));
      expect(shownOf(closed, commented).lastKept?.newNumber).toBe(near(commented).at(-1));
    }),
  );
});

test("the lines left out over one that shows, or at the run's end, are as many as are between it and the one that shows before it", () => {
  fc.assert(
    fc.property(commentedLines, presses, (commented, pressed) => {
      const run = shownOf(opening(commented, pressed), commented);
      const left = gapsIn(run).filter(({ count }) => count > 0);

      expect(countsIn(run)).toStrictEqual(left.map(({ count }) => count));
      expect(run.over.map(({ index, line }) => [run.lines[index], line.newNumber])).toStrictEqual(
        left.filter(({ under }) => under <= 40).map(({ under }) => [lineAt(under), under]),
      );
    }),
  );
});

test("opening lines left out shows them, and changes nothing else that's left out", () => {
  fc.assert(
    fc.property(commentedLines, presses, fc.nat(9), (commented, pressed, press) => {
      const before = shownOf(opening(commented, pressed), commented);
      const after = shownOf(opening(commented, [...pressed, press]), commented);
      const counts = countsIn(before);

      expect(countsIn(after)).toStrictEqual(
        counts.toSpliced(press % Math.max(1, counts.length), 1),
      );
      expect(numbersOf(after)).toStrictEqual(expect.arrayContaining(numbersOf(before)));
    }),
  );
});

test("once all of a run's lines are opened, a part at a time, it shows all of them, the same ones, whatever's commented on since", () => {
  fc.assert(
    fc.property(commentedLines, commentedLines, (commented, since) => {
      const run = shownOf(opening(commented, [0, 0, 0, 0, 0]), since);

      expect(run.lines).toStrictEqual(linesFrom(1, 40));
      expect(foldsIn(run)).toStrictEqual([]);
    }),
  );
});

test("what's opened of a run stays open as other lines are commented on, or none, and as the run gets more at its start", () => {
  fc.assert(
    fc.property(
      commentedLines,
      presses,
      commentedLines,
      fc.integer({ min: -30, max: 1 }),
      (commented, pressed, since, first) => {
        const shown = opening(commented, pressed);
        const before = numbersOf(shownOf(shown, commented));
        const kept = new Set(near(commented));

        expect(numbersOf(shownOf(shown, since, [first, 40]))).toStrictEqual(
          expect.arrayContaining(before.filter((number) => !kept.has(number))),
        );
      },
    ),
  );
});

test("hiding a run leaves out as many as it says, all but those near one commented on", () => {
  fc.assert(
    fc.property(commentedLines, presses, (commented, pressed) => {
      const shown = opening(commented, pressed);
      const before = shownOf(shown, commented);

      expect(numbersOf(shownOf(closedAbove(shown, 0), commented))).toStrictEqual(near(commented));
      expect(before.hides).toBe(before.lines.length - near(commented).length);
      expect(showsAny(shown)).toBe(before.hides > 0);
    }),
  );
});

test("the bar at a run's end shows the lines left out there, or where none are, hides those the run shows but for those near one commented on", () => {
  const commented = new Map([[10, 1]]);
  const all = openedAbove(closed, 0);

  expect(atBar(shownOf(closed, nothing))).toStrictEqual({ unchanged: 40, shown: "hidden" });
  expect(atBar(shownOf(closed, commented))).toStrictEqual({ unchanged: 27, shown: "hidden" });
  expect(atBar(shownOf(all, nothing))).toStrictEqual({ unchanged: 40, shown: "open" });
  expect(atBar(shownOf(all, commented))).toStrictEqual({ unchanged: 33, shown: "open" });
  expect(atBar(shownOf(closed, new Map([[10, 1]]), [7, 13]))).toStrictEqual({
    unchanged: 0,
    shown: "open",
  });
});

test("each run of unchanged lines shows those near one commented on in it, the one after the last hunk too", () => {
  const runs = runsShown(
    { before: linesFrom(1, 40), after: [linesFrom(48, 87)] },
    openedAbove(closed, 0),
    ({ newNumber }) => Number(newNumber === 60),
  );

  expect(runs.map(({ lines }) => lines.length)).toStrictEqual([40, 7]);
  expect(runs[1]?.over.map(({ run, count }) => [run, count])).toStrictEqual([[1, 9]]);
});

test("the bar at the end of a diff is for the run after its last hunk, and for that of a diff without hunks only where it shows some of its lines", () => {
  const commented = shownOf(closed, new Map([[10, 1]]));
  const hidden = shownOf(closed, nothing);

  expect(atEnd([])).toBeUndefined();
  expect(atEnd([hidden])).toBeUndefined();
  expect(atEnd([commented])).toStrictEqual(atBar(commented));
  expect(atEnd([commented, hidden])).toStrictEqual(atBar(hidden));
});

test("a run without any lines shows none, and leaves none out", () => {
  expect(runsShown({ before: [], after: [] }, closed, () => 0)).toStrictEqual([emptyRun]);
});

test("over the bar at the end of a diff, the last of the unchanged lines that show whatever's asked stays, or else the last hunk", () => {
  const commented = shownOf(closed, new Map([[10, 1]]));
  const hidden = shownOf(closed, nothing);

  expect(idOverEnd("view:0", 2, [hidden, hidden, commented])).toBe(
    unchangedLineId("view:0", lineAt(13)),
  );
  expect(idOverEnd("view:0", 2, [commented, commented, hidden])).toBe(hunkId("view:0", 1));
  expect(idOverEnd("view:0", 2, [])).toBe(hunkId("view:0", 1));
});
