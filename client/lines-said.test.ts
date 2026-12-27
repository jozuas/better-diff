import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Kind } from "./line-cursor";
import { numberLines } from "./lines";
import type { NumberedLine } from "./lines";
import { linesSaid } from "./lines-said";
import { shows } from "./side-by-side";
import type { Side } from "./side-by-side";

// A hunk that starts at line 12 of the old version and 13 of the new one: an unchanged line, a removed
// one, two added ones, a blank one, and another unchanged.
const hunk = numberLines({
  oldStart: 12,
  newStart: 13,
  lines: [
    { kind: "context", text: "## Limits", newline: true, runs: [] },
    { kind: "removed", text: "Each client gets 100 requests.", newline: true, runs: [] },
    { kind: "added", text: "\tEach client gets 10.  ", newline: true, runs: [] },
    { kind: "added", text: "It's told so.", newline: true, runs: [] },
    { kind: "added", text: " \t", newline: true, runs: [] },
    { kind: "context", text: "The end", newline: true, runs: [] },
  ],
});

function said(anchor: number, head: number, side?: Side): string {
  return linesSaid(hunk, { anchor, head, side });
}

test("a line selected is read out as added, removed or neither, with its number and what it says, or that it's blank", () => {
  expect([0, 1, 2, 4].map((line) => said(line, line))).toStrictEqual([
    "Line 13: ## Limits",
    "Removed line 13: Each client gets 100 requests.",
    "Added line 14: Each client gets 10.",
    "Added line 16, blank",
  ]);
  expect([said(0, 0, "old"), said(0, 0, "new")]).toStrictEqual([
    "Line 12: ## Limits",
    "Line 13: ## Limits",
  ]);
});

test("of a long line, the start is read out", () => {
  const lines = numberLines({
    oldStart: 1,
    newStart: 1,
    lines: [{ kind: "added", text: `  ${"a".repeat(200)}b`, newline: true, runs: [] }],
  });

  expect(linesSaid(lines, { anchor: 0, head: 0, side: undefined })).toBe(
    `Added line 1: ${"a".repeat(200)}`,
  );
});

test("of several lines selected, whichever end they're selected from, the first and the last are read out, in the version that has both, or else each as what it is", () => {
  expect([said(2, 4), said(4, 2), said(0, 5), said(0, 1), said(0, 5, "old")]).toStrictEqual([
    "Lines 14 to 16 selected",
    "Lines 14 to 16 selected",
    "Lines 13 to 17 selected",
    "Lines 12 to 13 selected",
    "Lines 12 to 14 selected",
  ]);
  expect(said(1, 3)).toBe("Removed line 13 to added line 15 selected");
});

test("that no lines are selected is read out of a selection of none", () => {
  expect(linesSaid([], { anchor: 0, head: 0, side: undefined })).toBe("No lines selected");
});

// The lines of the hunk that what's read out of them names, by their versions' numbers.
function named(lines: readonly NumberedLine[], text: string): number[][] {
  const [first, last] = [...text.matchAll(/(?:^|\s)(?<number>\d+)/gu)].map(({ groups }) =>
    Number(groups?.["number"]),
  );

  return (["oldNumber", "newNumber"] as const).map((version) =>
    [first, last].map((number) => lines.findIndex((line) => line[version] === number)),
  );
}

// Several lines of a hunk selected, whose first and last a version both has.
const selections = fc
  .record({
    oldStart: fc.integer({ min: 1, max: 50 }),
    newStart: fc.integer({ min: 1, max: 50 }),
    kinds: fc.array(fc.constantFrom<Kind>("context", "removed", "added"), { minLength: 2 }),
    side: fc.constantFrom<Side | undefined>(undefined, "old", "new"),
    picks: fc.tuple(fc.nat(), fc.nat()),
  })
  .map(({ oldStart, newStart, kinds, side, picks }) => {
    const lines = numberLines({
      oldStart,
      newStart,
      lines: kinds.map((kind) => ({ kind, text: "text", newline: true, runs: [] })),
    });

    const shown = lines.flatMap(({ kind }, index) => (shows(side, kind) ? [index] : []));
    const [anchor = 0, head = 0] = picks.map((pick) => shown[pick % shown.length]);

    return {
      lines,
      cursor: { anchor, head, side },
      ends: [Math.min(anchor, head), Math.max(anchor, head)],
    };
  })
  .filter(
    ({ lines, ends: [first = 0, last = 0] }) =>
      first !== last && new Set([lines[first]?.kind, lines[last]?.kind, "context"]).size < 3,
  );

test("several lines selected are read out by the numbers of the first and the last in a version, where one has both", () => {
  fc.assert(
    fc.property(selections, ({ lines, cursor, ends }) => {
      const text = linesSaid(lines, cursor);

      expect(text).toMatch(/^Lines \d+ to \d+ selected$/u);
      expect(named(lines, text)).toContainEqual(ends);
    }),
  );
});
