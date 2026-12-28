import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { selectedIn, selectedLines, selectedOf } from "./selection";
import type { SelectedLines } from "./selection";

const names = ["a", "b", "c", "d"];

// Lines selected in a hunk known by one of the names.
const selection: fc.Arbitrary<SelectedLines> = fc.record({
  path: filePath,
  hunk: fc.constantFrom(...names),
  first: fc.nat(3),
  last: fc.nat(3),
});

test("the lines selected are those of the hunk they were selected in, wherever it is by now, and its file in the view", () => {
  fc.assert(
    fc.property(
      selection,
      fc.nat(2),
      fc.shuffledSubarray(names, { minLength: 4 }),
      (selected, file, hunks) => {
        const { hunk, first, last } = selected;
        const range = selectedIn(selected, file, hunks);

        expect(hunks.filter((_, index) => index === range?.hunk)).toStrictEqual([hunk]);
        expect({ ...range, hunk }).toStrictEqual({ file, hunk, first, last });
      },
    ),
  );
});

test("no lines are selected of a file that hasn't the hunk they were selected in", () => {
  fc.assert(
    fc.property(selection, fc.nat(2), fc.shuffledSubarray(names), (selected, file, hunks) => {
      const others = hunks.filter((name) => name !== selected.hunk);

      expect(selectedIn(selected, file, others)).toBeUndefined();
      expect(selectedIn(undefined, file, hunks)).toBeUndefined();
    }),
  );
});

test("the lines selected are of the file at their path, wherever it is in the view", () => {
  fc.assert(
    fc.property(selection, fc.uniqueArray(filePath), (selected, paths) => {
      const others = paths.filter((path) => path !== selected.path);

      expect(selectedOf(selected, selected.path)).toBe(selected);
      expect(others.filter((path) => selectedOf(selected, path) !== undefined)).toStrictEqual([]);
      expect(selectedOf(undefined, selected.path)).toBeUndefined();
    }),
  );
});

const lines: SelectedLines = { path: "a.txt", hunk: "b", first: 2, last: 4 };

const others: SelectedLines[] = [
  { ...lines, path: "b.txt", hunk: "c" },
  { ...lines, hunk: "c" },
  { ...lines, first: 3 },
  { ...lines, last: 3 },
];

test("what's selected stays the same while the selection touches the same lines of the same hunk", () => {
  expect(selectedLines(lines, { ...lines })).toBe(lines);
});

test("what's selected is what the selection touches now once it touches others, or did none before, and nothing once it touches none", () => {
  const nothing = others.find(({ hunk }) => hunk === "none");

  expect(others.map((now) => selectedLines(lines, now))).toStrictEqual(others);
  expect(others.map((now) => selectedLines(nothing, now))).toStrictEqual(others);
  expect(selectedLines(lines, nothing)).toBeUndefined();
  expect(selectedLines(nothing, nothing)).toBeUndefined();
});
