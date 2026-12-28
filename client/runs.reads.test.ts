import * as fc from "fast-check";
import { expect, test } from "vitest";

import { carriedOver, entireShown, nothingCarried, openedAbove } from "./runs";
import type { HunkAt } from "./same-hunks";

const version = fc.string({ unit: "binary" });

const read = fc.record({ version });

test("a read of the entire file shows once it's of the version of the diff shown, whether one showed before or not", () => {
  fc.assert(
    fc.property(read, fc.boolean(), (entire, showing) => {
      expect(entireShown(entire, entire.version, showing)).toBe(entire);
    }),
  );
});

test("a read of the entire file of another version than the diff shown doesn't start to show", () => {
  fc.assert(
    fc.property(read, version, (entire, shown) => {
      fc.pre(shown !== entire.version);

      expect(entireShown(entire, shown, false)).toBeUndefined();
    }),
  );
});

test("once a read of the entire file shows, the one read last shows, of whichever version", () => {
  fc.assert(
    fc.property(read, version, (entire, shown) => {
      expect(entireShown(entire, shown, true)).toBe(entire);
    }),
  );
});

test("the entire file doesn't show until it's read", () => {
  fc.assert(
    fc.property(version, fc.boolean(), (shown, showing) => {
      expect(entireShown(undefined, shown, showing)).toBeUndefined();
    }),
  );
});

const before = [
  { oldStart: 10, newStart: 10, lines: [] },
  { oldStart: 50, newStart: 50, lines: [] },
];

const carried = carriedOver<HunkAt[]>(nothingCarried("a"), before);
const openAbove50 = { ...carried, shown: openedAbove(carried.shown, 1) };

test("runs carried over to the hunks they were carried over to last stay as they are, so what's rendered with them isn't rendered again", () => {
  expect(carriedOver(openAbove50, before)).toBe(openAbove50);
});

test("runs carried over to the hunks of another read, with a hunk added above the others, keep the run open above the hunk it was open above", () => {
  const after = [
    { oldStart: 1, newStart: 1, lines: [] },
    { oldStart: 10, newStart: 11, lines: [] },
    { oldStart: 50, newStart: 51, lines: [] },
  ];

  const now = carriedOver(openAbove50, after);

  expect(now.hunks).toBe(after);
  expect(now.shown.runs.map((open) => open.length)).toStrictEqual([0, 0, 1]);
  expect(now.known.hunks.slice(1)).toStrictEqual(carried.known.hunks);
});
