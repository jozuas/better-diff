import * as fc from "fast-check";
import { expect, test } from "vitest";

import { comparedCommit, comparisonOf, feature } from "../test/compared";
import {
  activeRow,
  compareKeyText,
  distanceText,
  moreText,
  otherOf,
  pickedWith,
  pickerLabels,
  rowSteps,
  steppedRow,
} from "./picker";

test("a row says how far its branch is from the other of the two, once it's counted", () => {
  expect(distanceText({ ahead: 7, behind: 3 })).toBe("↑7 ↓3");
  expect(distanceText({ ahead: 0, behind: 0 })).toBe("↑0 ↓0");
});

test.each([null, undefined])("a row says nothing of a distance that's %j", (distance) => {
  expect(distanceText(distance)).toBe("");
});

test("the arrow keys step to the next row and the one before", () => {
  expect(rowSteps).toStrictEqual({ down: 1, up: -1 });
});

test.each([
  [1, 1, 3, 2],
  [1, -1, 3, 0],
  [2, 1, 3, 2],
  [0, -1, 3, 0],
  [0, 1, 1, 0],
  [0, 1, 0, 0],
] as const)("from row %i, a step of %i among %i rows reaches row %i", (index, step, count, to) => {
  expect(steppedRow(index, step, count)).toBe(to);
});

test("a step moves one row at most, and never past either end", () => {
  fc.assert(
    fc.property(
      fc
        .integer({ min: 1, max: 200 })
        .chain((count) => fc.tuple(fc.constant(count), fc.nat(count - 1))),
      fc.constantFrom(1, -1),
      ([count, index], step) => {
        const to = steppedRow(index, step, count);

        expect(to).toBeGreaterThanOrEqual(0);
        expect(to).toBeLessThan(count);
        expect([0, step]).toContain(to - index);
      },
    ),
  );
});

test.each([
  [0, 5, 0],
  [4, 5, 4],
  [4, 2, 1],
  [2, 2, 1],
])("the row active at %i, of %i rows, is the one at %i", (active, count, row) => {
  expect(activeRow(active, count)).toBe(row);
});

test("picking a row picks it for the one the picker is of, and leaves the other", () => {
  const picked = { base: "refs/heads/main", head: "1234abcd" };

  expect(pickedWith(picked, "base", "refs/heads/other")).toStrictEqual({
    base: "refs/heads/other",
    head: "1234abcd",
  });
  expect(pickedWith(picked, "head", "refs/heads/other")).toStrictEqual({
    base: "refs/heads/main",
    head: "refs/heads/other",
  });
  expect(pickedWith(picked, "head", "worktree")).toStrictEqual({
    base: "refs/heads/main",
    head: "worktree",
  });
  expect(picked).toStrictEqual({ base: "refs/heads/main", head: "1234abcd" });
});

test.each([
  ["base", "B"],
  ["head", "H"],
  ["swap", "R"],
] as const)("the key for %s is written %s, on a Mac and elsewhere", (command, text) => {
  expect(compareKeyText(command, true)).toBe(text);
  expect(compareKeyText(command, false)).toBe(text);
});

test("a picker is named by which of the two it picks", () => {
  expect(pickerLabels).toStrictEqual({ base: "Compare with base", head: "Compare head" });
});

test("the base's picker counts each branch's distance from the head", () => {
  expect(otherOf("base", comparisonOf())).toBe("aaaa1111");
  expect(otherOf("base", comparisonOf({ head: feature }))).toBe("dddd4444");
  expect(otherOf("base", comparisonOf({ head: comparedCommit("1234abcd") }))).toBe("1234abcd");
});

test("the head's picker counts each branch's distance from the base, if there is one", () => {
  expect(otherOf("head", comparisonOf())).toBe("bbbb2222");
  expect(otherOf("head", comparisonOf({ base: feature }))).toBe("dddd4444");
  expect(otherOf("head", comparisonOf({ base: null }))).toBeNull();
});

test("a picker says how many more branches there are than it shows, if any", () => {
  expect(moreText(0)).toBe("");
  expect(moreText(1)).toBe("1 more");
  expect(moreText(150)).toBe("150 more");
});
