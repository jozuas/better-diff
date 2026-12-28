import * as fc from "fast-check";
import { expect, test } from "vitest";

import { selectedIn, selectedLines, selectedOf } from "./selection";
import type { SelectedLines } from "./selection";

const names = ["a", "b", "c", "d"];

// Lines selected in one of a view's files, of a hunk known by one of the names.
const selection: fc.Arbitrary<SelectedLines> = fc.record({
  range: fc.record({
    file: fc.nat(2),
    hunk: fc.nat(3),
    first: fc.nat(3),
    last: fc.nat(3),
  }),
  hunk: fc.constantFrom(...names),
});

test("the lines selected are those of the hunk they were selected in, wherever it is by now", () => {
  fc.assert(
    fc.property(
      selection,
      fc.nat(2),
      fc.shuffledSubarray(names, { minLength: 4 }),
      (selected, file, hunks) => {
        const range = selectedIn(selected, file, hunks);

        expect(hunks.filter((_, index) => index === range?.hunk)).toStrictEqual([selected.hunk]);
        expect({ ...range, hunk: selected.range.hunk }).toStrictEqual({ ...selected.range, file });
      },
    ),
  );
});

test("no lines are selected of a file that hasn't the hunk they were selected in", () => {
  fc.assert(
    fc.property(selection, fc.nat(2), fc.shuffledSubarray(names), (selected, file, hunks) => {
      const others = hunks.filter((name) => name !== selected.hunk);

      expect(selectedIn(selected, file, others)).toBeUndefined();
    }),
  );
  expect(selectedIn(undefined, 0, names)).toBeUndefined();
});

test("the lines selected are of one of the view's files", () => {
  fc.assert(
    fc.property(selection, (selected) => {
      const files = [0, 1, 2].filter((file) => selectedOf(selected, file) === selected);

      expect(files).toStrictEqual([selected.range.file]);
      expect(selectedOf(selected, 3)).toBeUndefined();
      expect(selectedOf(undefined, selected.range.file)).toBeUndefined();
    }),
  );
});

const lines: SelectedLines = { range: { file: 0, hunk: 1, first: 2, last: 4 }, hunk: "b" };

const others: SelectedLines[] = [
  { ...lines, range: { ...lines.range, file: 1 } },
  { ...lines, range: { ...lines.range, hunk: 0 } },
  { ...lines, range: { ...lines.range, first: 3 } },
  { ...lines, range: { ...lines.range, last: 3 } },
  { ...lines, hunk: "c" },
];

test("what's selected stays the same while the selection touches the same lines of the same hunk", () => {
  expect(selectedLines(lines, { ...lines, range: { ...lines.range } })).toBe(lines);
});

test("what's selected is what the selection touches now once it touches others, or did none before, and nothing once it touches none", () => {
  const nothing = others.find(({ hunk }) => hunk === "none");

  expect(others.map((now) => selectedLines(lines, now))).toStrictEqual(others);
  expect(others.map((now) => selectedLines(nothing, now))).toStrictEqual(others);
  expect(selectedLines(lines, nothing)).toBeUndefined();
  expect(selectedLines(nothing, nothing)).toBeUndefined();
});
