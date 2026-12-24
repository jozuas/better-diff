import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { ListedCommit } from "../shared/comparison";
import { commitOf } from "../test/compared";
import { askedExamples, askedRange, historyOf, rangeIn, since } from "../test/histories";
import type { Asked, Group, Planned } from "../test/histories";
import { rangeTo, selectedRows } from "./commit-range";
import type { GroupRows } from "./commit-range";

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
