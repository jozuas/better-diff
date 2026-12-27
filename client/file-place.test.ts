import * as fc from "fast-check";
import { expect, test } from "vitest";

import { placeRemoved } from "../shared/removed";
import { diffHunks, numberedFile, partlyStaged } from "../test/comments";
import { byPlace, isSameFocus, placeInHunk, placeOfLine } from "./file-place";
import type { FilePlace } from "./file-place";
import { numberLines } from "./lines";
import type { NumberedLine } from "./lines";
import { reviewedFile } from "./numbering";

const file = numberedFile("a.txt");

const { unknown } = { unknown: undefined };

const placeIn: fc.Arbitrary<FilePlace> = fc.record({
  path: fc.constantFrom("a.txt", "b.txt", "B.txt"),
  line: fc.constantFrom(0, 1, 1.5, 2),
});

function isAt(place: FilePlace): (other: FilePlace) => boolean {
  return ({ path, line }) => path === place.path && line === place.line;
}

test("places come in the order of their files' paths, and in one file, in that of its lines", () => {
  fc.assert(
    fc.property(fc.array(placeIn), (places) => {
      const inOrder = ["B.txt", "a.txt", "b.txt"].flatMap((path) =>
        [0, 1, 1.5, 2].flatMap((line) => places.filter(isAt({ path, line }))),
      );

      expect(places.toSorted(byPlace)).toStrictEqual(inOrder);
    }),
  );
});

test("focus is in the same place only in the same file, on the same line, and in the same of what's under it", () => {
  const from = { path: "a.txt", line: 1, keys: ["reply:1", "thread:t1"] };

  expect(isSameFocus(from, { ...from, keys: [...from.keys] })).toBe(true);
  expect(isSameFocus(from, { ...from, path: "b.txt" })).toBe(false);
  expect(isSameFocus(from, { ...from, line: 2 })).toBe(false);
  expect(isSameFocus(from, { ...from, keys: ["thread:t1"] })).toBe(false);
  expect(isSameFocus(from, { ...from, keys: ["reply:1thread:t1"] })).toBe(false);
});

// Where each of the lines is among its file's, as placed.
function placesOf(lines: readonly NumberedLine[], of = file): number[] {
  return lines.map((_, index) => placeOfLine(lines, index, of));
}

// Whether the worktree has the line, as a diff that goes to it numbers its lines.
function isInWorktree({ newNumber }: NumberedLine): boolean {
  return newNumber !== undefined;
}

test("a line the worktree has is at its number there, and one it hasn't after every line of its hunk before it that it has, and before every one after it", () => {
  fc.assert(
    fc.property(diffHunks, ({ numbered }) => {
      for (const lines of numbered.filter((each) => each.some(isInWorktree))) {
        const places = placesOf(lines);

        expect(places).toStrictEqual(places.toSorted((one, other) => one - other));
        expect(places.filter(Number.isInteger)).toStrictEqual(
          lines.filter(isInWorktree).map(({ newNumber }) => newNumber),
        );
      }
    }),
  );
});

test("no two lines of a hunk are at the same place, so those removed one after another are each after the one before", () => {
  fc.assert(
    fc.property(diffHunks, ({ numbered }) => {
      for (const lines of numbered) {
        expect(new Set(placesOf(lines)).size).toBe(lines.length);
      }
    }),
  );
});

test("the lines of a hunk the worktree has none of are where the file's removed ones are, by their numbers, as in a file deleted, and where the diff has new ones, at the diff's numbers", () => {
  const lines = numberLines({
    oldStart: 4,
    newStart: 0,
    lines: ["a", "b"].map((text) => ({ kind: "removed", text, newline: true, runs: [] })),
  });

  expect(placesOf(lines)).toStrictEqual([placeRemoved(0, 4), placeRemoved(0, 5)]);
  expect(placeOfLine(lines, 1, unknown)).toBe(placeRemoved(0, 5));
  expect(placeInHunk({ oldStart: 0, newStart: 0, lines: [] }, undefined, file)).toBeLessThan(1);
});

test("a line of a diff the worktree's lines are numbered otherwise in is at its number in the worktree, and where that isn't known, at the diff's", () => {
  fc.assert(
    fc.property(partlyStaged, ({ versions, diffs }) => {
      const { hunks, review } = diffs.staged;
      const staged = reviewedFile({ diff: "staged", path: "a.txt" }, { review });

      for (const lines of hunks.map(numberLines)) {
        const places = placesOf(lines, staged);

        expect(places).toStrictEqual(places.toSorted((one, other) => one - other));

        const inIndex = lines.filter(isInWorktree);
        const inBoth = inIndex.filter(({ text }) => versions.worktree.includes(text));

        expect(inBoth.map((line) => places[lines.indexOf(line)])).toStrictEqual(
          inBoth.map(({ text }) => versions.worktree.indexOf(text) + 1),
        );
        expect(
          inIndex.map((line) => placeOfLine(lines, lines.indexOf(line), unknown)),
        ).toStrictEqual(inIndex.map(({ newNumber }) => newNumber));
      }
    }),
  );
});

test("focus in a hunk's bar is before all of its lines, and after those before the hunk, and with lines of it selected, on the first of those", () => {
  fc.assert(
    fc.property(diffHunks, fc.nat(), ({ diff }, nth) => {
      const hunks = diff.hunks.filter(({ lines }) => lines.length > 0);

      for (const hunk of hunks) {
        const places = placesOf(numberLines(hunk));
        const first = nth % places.length;

        expect(placeInHunk(hunk, undefined, file)).toBeLessThan(Math.min(...places));
        expect(placeInHunk(hunk, { first }, file)).toBe(places[first]);
      }

      for (const hunk of hunks.filter((each) => numberLines(each).some(isInWorktree))) {
        expect(placeInHunk(hunk, undefined, file)).toBeGreaterThan(hunk.newStart - 1);
      }
    }),
  );
});
