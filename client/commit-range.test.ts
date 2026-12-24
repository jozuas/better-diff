import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { ListedCommit } from "../shared/comparison";
import { commitOf } from "../test/compared";
import { askedExamples, askedRange, historyOf, rangeIn, since } from "../test/histories";
import type { Asked, Group, Planned } from "../test/histories";
import { rangeBy, rangeTo, selectedAt, selectedRows } from "./commit-range";
import type { GroupRows } from "./commit-range";
import { commitOfStop, selectedStop } from "./sidebar-stops";
import type { Selected, SelectedIn } from "./tab-state";

// The hash of the history's commit in the place.
function hashOf(place: number): string {
  return `c${place}`;
}

// The group's rows, the last commits first, each with how many commits it has in its history that
// the group leaves out, and how many its first parent has.
function rowsOf(history: readonly Planned[], { to, not }: Group): ListedCommit[] {
  const listed = new Set(since(history, to, not));

  function outside(place: number | null): number {
    return [...historyOf(history, place)].filter((each) => !listed.has(each)).length;
  }

  return [...listed]
    .toSorted((one, other) => other - one)
    .map((place) => {
      const parents = history[place]?.parents ?? [];

      return commitOf({
        hash: hashOf(place),
        follows: parents.map(hashOf),
        outside: outside(place),
        outsideBefore: outside(parents[0] ?? null),
      });
    });
}

function inCommits(commits: readonly ListedCommit[]): GroupRows {
  return { section: { group: "commits" }, commits };
}

// What Shift-clicking the commit in the second place selects with the one in the first selected.
function shiftClicked({ history, group, ends: [one, other] }: Asked) {
  return rangeTo(
    { group: "commits", hash: hashOf(one) },
    { group: "commits", hash: hashOf(other) },
    [inCommits(rowsOf(history, group))],
  );
}

// What it should select: the range between the two where there's one, or else the second alone.
function expectedOf({ history, group, ends }: Asked) {
  const [one, other] = ends;

  return one !== other && rangeIn(history, ends, group)
    ? { group: "commits", anchor: hashOf(one), reached: hashOf(other) }
    : { group: "commits", hash: hashOf(other) };
}

// The hashes of the commits selected by it, where the two are one or have a range between them.
function commitsOf({ history, group, ends }: Asked) {
  const [one, other] = ends;
  const range = rangeIn(history, ends, group);

  return range && new Set((one === other ? [other] : range.commits).map(hashOf));
}

test("shift-clicking a commit's row selects the commits from the one selected to it, whichever is newer, where the range's diff has no changes but its commits', and else the commit alone", () => {
  fc.assert(
    fc.property(askedRange, (asked) => {
      expect(shiftClicked(asked)).toStrictEqual(expectedOf(asked));
    }),
    { examples: askedExamples },
  );
});

test("the rows of a range selected are those of the commits whose changes its diff has, and of a commit selected, its own", () => {
  fc.assert(
    fc.property(askedRange, (asked) => {
      const commits = commitsOf(asked);

      fc.pre(commits !== undefined);

      const rows = inCommits(rowsOf(asked.history, asked.group));

      expect(selectedRows(shiftClicked(asked), rows)).toStrictEqual(commits);
    }),
    { examples: askedExamples.filter(([asked]) => commitsOf(asked)) },
  );
});

// COMMITS's rows of three commits, one on another, and NEW ON BASE's of one.
const [c3, c2, c1] = [
  commitOf({ hash: "c3", follows: ["c2"], outside: 1, outsideBefore: 1 }),
  commitOf({ hash: "c2", follows: ["c1"], outside: 1, outsideBefore: 1 }),
  commitOf({ hash: "c1", follows: ["c0"], outside: 1, outsideBefore: 1 }),
];

const own = inCommits([c3, c2, c1]);

const groups: GroupRows[] = [
  { section: { group: "newOnBase" }, commits: [commitOf({ hash: "n1", follows: ["c0"] })] },
  own,
];

const toC1 = { group: "commits", hash: "c1" } as const;

test("shift-clicking a commit's row with a range selected selects the commits from the one the range was selected from", () => {
  const range = { group: "commits", anchor: "c2", reached: "c3" } as const;

  expect(rangeTo(range, toC1, groups)).toStrictEqual({ ...range, reached: "c1" });
  expect(rangeTo(range, { group: "commits", hash: "c2" }, groups)).toStrictEqual({
    group: "commits",
    hash: "c2",
  });
});

test.each([
  ["the uncommitted changes are selected", "uncommitted"],
  ["all the head's commits are selected", "commits"],
  ["a commit new on the base is selected", { group: "newOnBase", hash: "n1" }],
  ["a commit its group no longer lists is selected", { group: "commits", hash: "gone" }],
  ["nothing is selected", undefined],
] as const)("shift-clicking a commit's row selects it alone where %s", (_, selected) => {
  expect(rangeTo(selected, toC1, groups)).toStrictEqual(toC1);
});

test("shift-clicking a row of a group that's gone selects its commit alone", () => {
  expect(rangeTo({ group: "commits", hash: "c3" }, toC1, [])).toStrictEqual(toC1);
});

// The commit in the place, as what's selected.
function commitAt(place: number) {
  return { group: "commits", hash: hashOf(place) } as const;
}

// What the steps with Shift, one after another, have selected of the rows, from the row of the
// commit in the place, with it selected, as each moves focus to the row it reaches.
function stepped(rows: GroupRows, place: number, steps: readonly (1 | -1)[]): Selected {
  let [selected, row]: [Selected, SelectedIn] = [commitAt(place), commitAt(place)];

  for (const step of steps) {
    const next = rangeBy(selected, row, [rows], step);

    selected = next ?? selected;
    row = commitOfStop(selectedStop(selected)) ?? row;
  }

  return selected;
}

// What they should: the commits from the one to that so many rows after it, or as near it as there
// are rows, whose commits each follow the next.
function expectedBy(count: number, place: number, steps: readonly (1 | -1)[]): Selected {
  let reached = place;

  for (const step of steps) {
    reached = Math.min(count - 1, Math.max(0, reached - step));
  }

  return reached === place
    ? commitAt(place)
    : { group: "commits", anchor: hashOf(place), reached: hashOf(reached) };
}

test("with Shift, ↓ and ↑ select the commits from the one they started at to the one they reach, stopping at the ends of the rows, and back where they started, it alone", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 6 }),
      fc.nat(),
      fc.array(fc.constantFrom<(1 | -1)[]>(1, -1), { maxLength: 8 }),
      (count, start, steps) => {
        const history = Array.from({ length: count }, (_, index) => ({
          parents: [index - 1].filter((parent) => parent >= 0),
          committed: 1000,
        }));

        const rows = inCommits(rowsOf(history, { to: count - 1, not: null }));

        expect(stepped(rows, start % count, steps)).toStrictEqual(
          expectedBy(count, start % count, steps),
        );
      },
    ),
  );
});

test("with Shift, ↓ and ↑ select what Shift-clicking the row after or before does, but nothing where that selects its commit alone, in place of a range", () => {
  fc.assert(
    fc.property(askedRange, fc.constantFrom(1, -1), ({ history, group, ends: [one] }, step) => {
      const rows = inCommits(rowsOf(history, group));
      const index = rows.commits.findIndex(({ hash }) => hash === hashOf(one));

      fc.pre(index !== -1);

      const clicked = rows.commits
        .slice(Math.max(0, index + step), index + step + 1)
        .map(({ hash }) => rangeTo(commitAt(one), { group: "commits", hash }, [rows]))
        .find((selected) => "anchor" in selected);

      expect(rangeBy(commitAt(one), commitAt(one), [rows], step)).toStrictEqual(clicked);
    }),
    { examples: askedExamples.map(([asked]) => [asked, 1]) },
  );
});

test("with Shift, ↓ and ↑ select from the commit selected, or a range's first, wherever focus is, and from the row with focus where none of its group's rows is selected", () => {
  const c2Row = { group: "commits", hash: "c2" } as const;
  const from = { group: "commits", anchor: "c3", reached: "c1" };

  expect(rangeBy({ group: "commits", hash: "c3" }, c2Row, groups, 1)).toStrictEqual(from);
  expect(
    rangeBy({ group: "commits", anchor: "c3", reached: "c2" }, c2Row, groups, 1),
  ).toStrictEqual(from);

  for (const selected of [
    undefined,
    "commits",
    { group: "commits", hash: "gone" },
    { group: "newOnBase", hash: "c3" },
  ] as const) {
    expect(rangeBy(selected, c2Row, groups, 1)).toStrictEqual({ ...from, anchor: "c2" });
  }
});

test("with Shift, ↓ selects nothing from a commit whose row is gone", () => {
  const c2At = { group: "commits", hash: "c2" } as const;

  expect(rangeBy(c2At, { group: "commits", hash: "gone" }, groups, 1)).toBeUndefined();
  expect(rangeBy(undefined, toC1, [], 1)).toBeUndefined();
});

test("a commit's row is one of a range of commits selected where the range has the commit, and is else the commit's alone", () => {
  const range = { group: "commits", anchor: "c2", reached: "c1" } as const;
  const c3Row = { group: "commits", hash: "c3" } as const;
  const onBase = { group: "newOnBase", hash: "c1" } as const;

  expect(selectedAt(range, toC1, groups)).toStrictEqual(range);
  expect(selectedAt(range, c3Row, groups)).toStrictEqual(c3Row);
  expect(selectedAt(range, onBase, groups)).toStrictEqual(onBase);
  expect(selectedAt("commits", toC1, groups)).toStrictEqual(toC1);
  expect(selectedAt(range, toC1, [])).toStrictEqual(toC1);
});

test("no rows are selected in a group where neither a commit nor a range of them is", () => {
  expect(selectedRows("commits", own)).toStrictEqual(new Set());
  expect(selectedRows(undefined, own)).toStrictEqual(new Set());
  expect(selectedRows({ group: "newOnBase", hash: "c1" }, own)).toStrictEqual(new Set());
  expect(selectedRows({ group: "newOnBase", anchor: "c1", reached: "c2" }, own)).toStrictEqual(
    new Set(),
  );
});

test("the rows selected of a range whose ends aren't both listed, as before more commits are, are its ends'", () => {
  const range = { group: "commits", anchor: "c3", reached: "older" } as const;

  expect(selectedRows(range, own)).toStrictEqual(new Set(["c3", "older"]));
  expect(selectedRows({ ...range, anchor: "newer", reached: "c1" }, own)).toStrictEqual(
    new Set(["newer", "c1"]),
  );
});
