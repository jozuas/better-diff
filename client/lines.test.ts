import * as fc from "fast-check";
import { expect, test } from "vitest";

import { hunkLines } from "../test/hunk-lines";
import { aboveHunks, belowHunks, lineKeys, numberLines, unchangedLines } from "./lines";
import type { AtBar, NumberedLine } from "./lines";

type Kind = "context" | "removed" | "added";

interface Line {
  kind: Kind;
  text: string;
  newline: boolean;
}

// The lines before a hunk in a version of the file, then the hunk's lines in that version.
function fileVersion(before: number, lines: readonly Line[], without: Kind): string[] {
  return [
    ...Array.from({ length: before }, () => "before"),
    ...lines.flatMap(({ kind, text }) => (kind === without ? [] : [text])),
  ];
}

// A hunk, the old and new versions of the file it's from, and each of its lines with the text the
// versions have where it is, or null for a version without it. Each of the hunk's lines has text no
// other line has, so a number can only find it where it is.
const hunkInFile = fc
  .record({
    oldBefore: fc.nat({ max: 20 }),
    newBefore: fc.nat({ max: 20 }),
    lines: fc.array(
      fc.record({
        kind: fc.constantFrom<Kind>("context", "removed", "added"),
        text: fc.string({ unit: "binary" }),
        newline: fc.boolean(),
      }),
      { minLength: 1 },
    ),
  })
  .map(({ oldBefore, newBefore, lines }) => {
    const unique = lines.map((line, index) => ({
      ...line,
      text: `${index} ${line.text}`,
      runs: [],
    }));

    return {
      hunk: { oldStart: oldBefore + 1, newStart: newBefore + 1, lines: unique },
      oldVersion: fileVersion(oldBefore, unique, "added"),
      newVersion: fileVersion(newBefore, unique, "removed"),
      found: unique.map(({ kind, text, newline }) => ({
        kind,
        text,
        newline,
        old: kind === "added" ? null : text,
        new: kind === "removed" ? null : text,
      })),
    };
  });

// The version's line with the number, or null for no number.
function lineAt(version: readonly string[], number: number | undefined): string | null | undefined {
  return number === undefined ? null : version[number - 1];
}

test("numbers each line where it is in the old version of the file and the new one, unless it isn't in that version", () => {
  fc.assert(
    fc.property(hunkInFile, ({ hunk, oldVersion, newVersion, found }) => {
      expect(
        numberLines(hunk).map(({ kind, text, newline, oldNumber, newNumber }) => ({
          kind,
          text,
          newline,
          old: lineAt(oldVersion, oldNumber),
          new: lineAt(newVersion, newNumber),
        })),
      ).toStrictEqual(found);
    }),
  );
});

// A line of a file as a diff with every line of context has it, with its runs: in the hunk at an
// index, or else unchanged, in the gap at an index, which is before the hunk with that index, or
// after the last.
interface FileLine extends Line {
  runs: NumberedLine["runs"];
  hunk: number | undefined;
  gap: number | undefined;
}

const lineText = fc.string({ unit: "binary" });

const hunkLine = fc.record({
  kind: fc.constantFrom<Kind>("context", "removed", "added"),
  text: lineText,
  newline: fc.boolean(),
});

function gapLines(texts: readonly string[], gap: number): Omit<FileLine, "runs">[] {
  return texts.map((text) => ({ kind: "context", text, newline: true, hunk: undefined, gap }));
}

// Where a hunk starts in a version, with `before` of its lines before it and `count` in it: git
// starts one without any at the line before it.
function startOf(before: number, count: number): number {
  return count > 0 ? before + 1 : before;
}

// How many of the lines are in a version.
function countIn(lines: readonly FileLine[], without: Kind): number {
  return lines.filter(({ kind }) => kind !== without).length;
}

// The gap's lines, each with the text of each version where it is.
function foundIn(lines: readonly FileLine[], gap: number): unknown[] {
  return lines.flatMap((line) =>
    line.gap === gap
      ? [
          {
            kind: "context",
            text: line.text,
            newline: true,
            runs: line.runs,
            old: line.text,
            new: line.text,
          },
        ]
      : [],
  );
}

// A file's lines, some in hunks and the rest unchanged, around them, the diff of the file, its
// versions, the unchanged lines before the first hunk and after each one, each with the text of
// each version where it is, whether any of the file's lines are above each hunk, and the texts of
// the lines after the last hunk, if there's one. Each line has
// text no other line has, so a number can only find it where it is, and runs no other line has.
// Hunks often have none of a version's lines, as where they only add or remove lines.
const fileInHunks = fc
  .record({
    sections: fc.array(
      fc.record({
        unchanged: fc.array(lineText, { maxLength: 4 }),
        hunk: fc.array(hunkLine, { minLength: 1, maxLength: 4 }),
      }),
      { maxLength: 4 },
    ),
    end: fc.array(lineText, { maxLength: 4 }),
  })
  .map(({ sections, end }) => {
    const lines = [
      ...sections.flatMap((section, hunk) => [
        ...gapLines(section.unchanged, hunk),
        ...section.hunk.map(({ kind, text, newline }) => ({
          kind,
          text,
          newline,
          hunk,
          gap: undefined,
        })),
      ]),
      ...gapLines(end, sections.length),
    ].map(({ kind, text, newline, hunk, gap }, index): FileLine => ({
      kind,
      text: `${index} ${text}`,
      newline,
      runs: [[index + 1, null]],
      hunk,
      gap,
    }));

    const hunks = sections.map((_, hunk) => {
      const before = lines.slice(
        0,
        lines.findIndex((line) => line.hunk === hunk),
      );

      const inHunk = lines.filter((line) => line.hunk === hunk);

      return {
        oldStart: startOf(countIn(before, "added"), countIn(inHunk, "added")),
        newStart: startOf(countIn(before, "removed"), countIn(inHunk, "removed")),
        lines: inHunk.map(({ kind, text, newline, runs }) => ({ kind, text, newline, runs })),
      };
    });

    return {
      diff: {
        hunks,
        contents: lines.flatMap(({ kind, text, runs }) =>
          kind === "removed" ? [] : [{ text, runs }],
        ),
      },
      versions: {
        old: lines.flatMap((line) => (line.kind === "added" ? [] : [line.text])),
        new: lines.flatMap((line) => (line.kind === "removed" ? [] : [line.text])),
      },
      found: {
        before: foundIn(lines, 0),
        after: sections.map((_, hunk) => foundIn(lines, hunk + 1)),
      },
      above: sections.map((_, hunk) => lines.findIndex((line) => line.hunk === hunk) > 0),
      below: lines.flatMap(({ gap, text }) =>
        sections.length > 0 && gap === sections.length ? [text] : [],
      ),
    };
  });

// The lines, each with the text each version has where its numbers say it is.
function read(
  versions: { old: string[]; new: string[] },
  lines: readonly NumberedLine[],
): unknown[] {
  return lines.map(({ kind, text, newline, runs, oldNumber, newNumber }) => ({
    kind,
    text,
    newline,
    runs,
    old: lineAt(versions.old, oldNumber),
    new: lineAt(versions.new, newNumber),
  }));
}

test("the unchanged lines are those of both versions before the first hunk and after each one, each numbered where it is in them, with its runs", () => {
  fc.assert(
    fc.property(fileInHunks, ({ diff, versions, found }) => {
      const { before, after } = unchangedLines(diff);

      expect({
        before: read(versions, before),
        after: after.map((lines) => read(versions, lines)),
      }).toStrictEqual(found);
    }),
  );
});

// What a bar's for, as what the runs of unchanged lines show says.
const bar = fc.record<AtBar>({ unchanged: fc.nat(), shown: fc.constantFrom("open", "hidden") });

test("a hunk's bar is for all the unchanged lines above it, between it and the hunk before it, or the start of the file, left out, until it's known what each is for, and separates it from any of the file's lines above it, shown or not", () => {
  fc.assert(
    fc.property(fileInHunks, fc.array(bar), ({ diff, found, above }, known) => {
      const gaps = [found.before, ...found.after]
        .slice(0, diff.hunks.length)
        .map((lines): AtBar => ({ unchanged: lines.length, shown: "hidden" }));

      const bars = [...known.slice(0, gaps.length), ...gaps.slice(known.length)];

      expect(aboveHunks(diff.hunks, known)).toStrictEqual(
        bars.map(({ unchanged, shown }, index) => ({
          hunk: diff.hunks[index],
          unchanged,
          shown,
          separates: above[index],
        })),
      );
    }),
  );
});

test("the bar at the end of a diff is for all the unchanged lines after its last hunk, left out, until it's known what it's for, and for none in a diff without hunks", () => {
  fc.assert(
    fc.property(fileInHunks, bar, ({ diff, below }, known) => {
      expect(belowHunks(diff.hunks, diff.contents.length)).toStrictEqual({
        unchanged: below.length,
        shown: "hidden",
      });
      expect(belowHunks(diff.hunks, diff.contents.length, known)).toBe(known);
    }),
  );
});

test("each of a hunk's lines has a key none of its other lines has", () => {
  fc.assert(
    fc.property(hunkLines, (lines) => {
      const keys = lineKeys(lines, 1);

      expect(new Set(keys).size).toBe(keys.length);
    }),
  );
});

const start = fc.integer({ min: 1, max: 99 });

test("the keys of a hunk's lines stay as others are added or removed above it, in either version", () => {
  fc.assert(
    fc.property(hunkLines, start, start, (lines, oldStart, newStart) => {
      expect(lineKeys(numberLines({ oldStart, newStart, lines }), oldStart)).toStrictEqual(
        lineKeys(lines, 1),
      );
    }),
  );
});

// The index of the first line at the index or after it that's of the old version, or how many there are.
function oldFrom(lines: readonly NumberedLine[], index: number): number {
  const next = lines.findIndex(({ kind }, line) => line >= index && kind !== "added");

  return next === -1 ? lines.length : next;
}

test("the keys of a hunk's lines stay as lines are added elsewhere in it, but for those added right after them", () => {
  fc.assert(
    fc.property(hunkLines, hunkLines, fc.nat(), (lines, others, at) => {
      const index = at % (lines.length + 1);
      const added = others.map((line) => ({ ...line, kind: "added" as const }));

      const now = numberLines({
        oldStart: 1,
        newStart: 1,
        lines: [...lines.slice(0, index), ...added, ...lines.slice(index)],
      });

      const keys = lineKeys(now, 1);
      const rest = oldFrom(lines, index);

      expect(keys.slice(0, index)).toStrictEqual(lineKeys(lines, 1).slice(0, index));
      expect(keys.slice(added.length + rest)).toStrictEqual(lineKeys(lines, 1).slice(rest));
    }),
  );
});

test("unchanged lines outside the hunks have their numbers in the old version for keys", () => {
  const lines = numberLines({
    oldStart: 40,
    newStart: 50,
    lines: ["a", "b"].map((text) => ({ kind: "context", text, newline: true, runs: [] })),
  });

  expect(lineKeys(lines)).toStrictEqual(["40", "41"]);
});
