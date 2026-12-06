import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchOf, commitOf, comparedCommit, comparisonOf, feature } from "../test/compared";
import {
  activeRow,
  compareKeyText,
  distanceText,
  isPicked,
  moreText,
  noneText,
  otherOf,
  pickedWith,
  pickerLabels,
  pickerList,
  pickerPlaceholders,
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

test("a picker's field says which of the two it picks, and what can be typed in it", () => {
  expect(pickerPlaceholders).toStrictEqual({
    base: "Base: a branch or commit",
    head: "Head: a branch or commit",
  });
});

const listed = {
  branches: [branchOf("main"), branchOf("origin/main", { ref: "refs/remotes/origin/main" })],
  readAt: 0,
};

// The labels of the rows a picker of one of the two marks as what's picked now, of a comparison.
function marked(
  picking: "base" | "head",
  comparison: ReturnType<typeof comparisonOf>,
  typed = "",
): string[] {
  return pickerList(picking, comparison, { listed, typed, named: commitOf() })
    .rows.filter((row) => isPicked(row, picking, comparison))
    .map(({ label }) => label);
}

test("a picker marks the row of what's picked now: its default's, until something else is picked, though a branch's row names the same branch", () => {
  expect(marked("base", comparisonOf())).toStrictEqual(["Default: origin/main"]);
  expect(marked("head", comparisonOf())).toStrictEqual(["Default: fix-login"]);
});

test("a picker marks the row of the branch picked, or of the commit, once what's typed names it, and never the other's of the two", () => {
  const picked = { base: "refs/remotes/origin/main", head: "refs/heads/main" };
  const comparison = comparisonOf({ picked });
  const atCommit = comparisonOf({ picked: { base: commitOf().hash, head: "worktree" } });

  expect(marked("base", comparison)).toStrictEqual(["origin/main"]);
  expect(marked("head", comparison)).toStrictEqual(["main"]);
  expect(marked("base", atCommit)).toStrictEqual([]);
  expect(marked("base", atCommit, "a1b2")).toStrictEqual([`Commit ${commitOf().short}`]);
  expect(marked("head", atCommit, "a1b2")).toStrictEqual([]);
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

const read = { listed: { branches: [], readAt: 0 }, typed: "zzz", named: null };

test("a picker without rows says that nothing matches what's typed, once it's read that nothing does", () => {
  expect(noneText(0, read)).toBe("No matching branch or commit");
});

test("a picker without rows and with nothing typed says there's no branch to pick", () => {
  expect(noneText(0, { ...read, typed: "", named: undefined })).toBe("No other branches");
});

test.each([
  ["the branches are listed", { ...read, listed: undefined }],
  ["nothing's typed, and the branches are listed", { ...read, typed: "", listed: undefined }],
  ["the commit what's typed names is read", { ...read, named: undefined }],
])("a picker without rows says nothing in their place until %s", (_, unread) => {
  expect(noneText(0, unread)).toBe("");
});

test("a picker with rows says nothing in their place, whatever it's read", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1 }),
      fc.string({ unit: "binary" }),
      fc.option(fc.constant(read.listed), { nil: undefined }),
      fc.option(fc.constant(null), { nil: undefined }),
      (rows, typed, branches, named) => {
        expect(noneText(rows, { listed: branches, typed, named })).toBe("");
      },
    ),
  );
});
