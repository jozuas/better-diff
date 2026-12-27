import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { asNumbered, partlyStaged } from "../test/comments";
import { hunkLines } from "../test/hunk-lines";
import { squeezed } from "../test/squeezed";
import { anchored, versionsOf } from "./anchors";
import type { Anchor } from "./comments";
import { numberLines } from "./lines";
import type { IndexedLine, NumberedLine } from "./lines";
import { numbered, versionOf } from "./numbering";
import type { Numbering } from "./numbering";
import type { Side } from "./side-by-side";

type Diff = RpcOutput<typeof diffRpc>;

const sides = fc.constantFrom<Side>("old", "new");

// How the review numbers lines, but for those of the numbers in each version, which it hasn't, as
// a line only the index has.
const leavingOut = fc
  .record({ head: fc.uniqueArray(fc.nat(20)), worktree: fc.uniqueArray(fc.nat(20)) })
  .map((missing): Numbering => ({
    head: {
      column: "old",
      number: (number) => (missing.head.includes(number) ? undefined : number),
      has: (number) => !missing.head.includes(number),
    },
    worktree: {
      column: "new",
      number: (number) => (missing.worktree.includes(number) ? undefined : number),
      has: (number) => !missing.worktree.includes(number),
    },
  }));

// What tells the line with the number on the side apart, as a simpler model has it: of every line
// the review numbers on the side, by its number, the texts of those numbered one after another
// before it and after it, up to three, as far as the lines have them.
function anchorModel(
  lines: readonly NumberedLine[],
  side: Side,
  numbering: Numbering,
  number: number,
  text: string,
): Anchor {
  const texts = new Map(
    lines.flatMap((line): [number, string][] => {
      const each = numbered(line, versionOf({ side }), numbering);

      return each === undefined ? [] : [[each, line.text]];
    }),
  );

  function run(step: -1 | 1): string[] {
    const found: string[] = [];

    for (let at = number + step; found.length < 3 && texts.has(at); at += step) {
      found.push(texts.get(at) ?? "");
    }

    return step === 1 ? found : found.toReversed();
  }

  return { text, before: run(-1), after: run(1) };
}

// A comment started on the line picked of those the review numbers on the side, and as the model
// has it, or neither, where the review numbers none of them there.
function startedAndModelled(
  lines: readonly NumberedLine[],
  side: Side,
  numbering: Numbering,
  picked: number,
): [unknown, unknown] {
  const on = lines.flatMap((line, index) => {
    const number = numbered(line, versionOf({ side }), numbering);

    return number === undefined ? [] : [{ index, line, number }];
  });

  const chosen = on[picked % Math.max(1, on.length)];

  if (chosen === undefined) {
    return [undefined, undefined];
  }

  const { index, line, number } = chosen;
  const target = { path: "a.txt", side, line: number };

  return [
    anchored(target, { index, line }, lines, numbering),
    { ...target, anchor: anchorModel(lines, side, numbering, number, line.text) },
  ];
}

test("a comment started on a line has the line's text, and those of up to three lines either side of it that its version has, one after another", () => {
  fc.assert(
    fc.property(hunkLines, sides, leavingOut, fc.nat(), (lines, side, numbering, picked) => {
      const [started, modelled] = startedAndModelled(lines, side, numbering, picked);

      expect(started).toStrictEqual(modelled);
    }),
  );
});

// A hunk's lines of the kinds, from line 3 of the old version and line 5 of the new one, each
// saying its kind and where it is.
function linesOf(kinds: readonly NumberedLine["kind"][]): NumberedLine[] {
  return numberLines({
    oldStart: 3,
    newStart: 5,
    lines: kinds.map((kind, at) => ({
      kind,
      text: `${kind} ${String(at)}`,
      newline: true,
      runs: [],
    })),
  });
}

// The line at the index of the lines.
function shownAt(lines: readonly NumberedLine[], index: number): IndexedLine {
  const line = lines[index];

  if (line === undefined) {
    throw new Error(`The lines have none at ${String(index)}.`);
  }

  return { index, line };
}

const mixed = linesOf(["context", "removed", "added", "context", "added", "context"]);

// How the review numbers lines, but the worktree's sixth, which it hasn't.
const leavingOutSix: Numbering = {
  ...asNumbered,
  worktree: {
    column: "new",
    number: (number) => (number === 6 ? undefined : number),
    has: (number) => number !== 6,
  },
};

test("what tells a line apart passes over lines of the other version among its own, and stops at a line its version hasn't", () => {
  const added = shownAt(mixed, 4);

  expect(anchored({ side: "new", line: 8 }, added, mixed, asNumbered).anchor).toStrictEqual({
    text: "added 4",
    before: ["context 0", "added 2", "context 3"],
    after: ["context 5"],
  });
  expect(anchored({ side: "new", line: 8 }, added, mixed, leavingOutSix).anchor).toStrictEqual({
    text: "added 4",
    before: ["context 3"],
    after: ["context 5"],
  });
  expect(
    anchored({ side: "old", line: 4 }, shownAt(mixed, 1), mixed, asNumbered).anchor,
  ).toStrictEqual({ text: "removed 1", before: ["context 0"], after: ["context 3", "context 5"] });
});

test("what tells a line apart has three lines either side of it at most", () => {
  const lines = linesOf(Array.from({ length: 9 }, () => "context"));

  expect(
    anchored({ side: "old", line: 7 }, shownAt(lines, 4), lines, asNumbered).anchor,
  ).toStrictEqual({
    text: "context 4",
    before: ["context 1", "context 2", "context 3"],
    after: ["context 5", "context 6", "context 7"],
  });
});

function contentsOf(lines: readonly string[]): Diff["contents"] {
  return lines.map((text) => ({ text, runs: [] }));
}

test("a file's versions are HEAD's lines and the worktree's, as its two diffs, read with every line, have them, without whitespace", () => {
  fc.assert(
    fc.property(partlyStaged, ({ versions, diffs }) => {
      const unstaged = { ...diffs.unstaged, contents: contentsOf(versions.worktree) };
      const staged = { ...diffs.staged, contents: contentsOf(versions.index) };

      expect(versionsOf(unstaged, staged)).toStrictEqual({
        head: versions.head.map(squeezed),
        worktree: versions.worktree.map(squeezed),
      });
    }),
  );
});

// How the review numbers lines where both the file's diffs number them, and change nothing of each
// other's versions.
const numbering = { path: "a.txt", staged: [], unstaged: [] };

// A diff of a version with the lines, from an empty one.
function adding(lines: readonly string[]): Read {
  return {
    hunks: [
      {
        oldStart: 0,
        newStart: 1,
        lines: lines.map((text) => ({ kind: "added", text, newline: true, runs: [] })),
      },
    ],
    contents: contentsOf(lines),
    review: numbering,
  };
}

type Read = Pick<Diff, "hunks" | "contents" | "review">;

// A diff without changes of a version with the lines, read with every one of them.
function unchanged(lines: readonly string[]): Read {
  return { hunks: [], contents: contentsOf(lines), review: numbering };
}

// The diff, read with how the review numbers lines, but where the diff on the side numbers none, as
// where a version it goes between is a binary file.
function without(diff: Read, side: "staged" | "unstaged"): Read {
  const review =
    side === "staged" ? { path: "a.txt", unstaged: [] } : { path: "a.txt", staged: [] };

  return { ...diff, review };
}

test("a file's versions are HEAD's lines as its staged diff has them, and the worktree's as its unstaged one has them, though they change nothing", () => {
  expect(versionsOf(adding(["a", "b c"]), unchanged([]))).toStrictEqual({
    head: [],
    worktree: ["a", "bc"],
  });
  expect(versionsOf(unchanged(["a", "b c"]), adding(["a", "b c"]))).toStrictEqual({
    head: [],
    worktree: ["a", "bc"],
  });
});

test("a file moved without git has HEAD's lines as its unstaged diff goes from them, at the path it was moved from, as its staged diff has none", () => {
  const moved: Read = {
    hunks: [
      {
        oldStart: 1,
        newStart: 1,
        lines: [
          { kind: "context", text: "a", newline: true, runs: [] },
          { kind: "removed", text: "b c", newline: true, runs: [] },
        ],
      },
    ],
    contents: contentsOf(["a"]),
    review: numbering,
  };

  expect(versionsOf(moved, unchanged([]))).toStrictEqual({ head: ["a", "bc"], worktree: ["a"] });
});

// The unstaged diff of a file moved without git once it's staged, which adds a line after the two the
// index has, the first of which HEAD hasn't, and the second of which is HEAD's second.
const movedOnceStaged = {
  hunks: [
    {
      oldStart: 1,
      newStart: 1,
      lines: [
        { kind: "context", text: "new", newline: true, runs: [] },
        { kind: "context", text: "b", newline: true, runs: [] },
        { kind: "added", text: "c", newline: true, runs: [] },
      ],
    },
  ],
  contents: contentsOf(["new", "b", "c"]),
  review: {
    path: "b.txt",
    staged: [
      {
        oldStart: 1,
        newStart: 1,
        lines: [{ kind: "removed" }, { kind: "added" }, { kind: "context" }],
      },
    ],
    unstaged: [],
  },
} satisfies Read;

test("a file moved without git once it's staged has HEAD's lines by their numbers there, without those the index hasn't", () => {
  expect(versionsOf(movedOnceStaged, unchanged([]))).toStrictEqual({
    head: Object.assign([], { 1: "b" }),
    worktree: ["new", "b", "c"],
  });
});

test("a file moved without git once it's staged has none of HEAD's lines where the staged diff numbers none, as of a binary file", () => {
  const { staged: _, ...review } = movedOnceStaged.review;

  expect(versionsOf({ ...movedOnceStaged, review }, unchanged([])).head).toBeNull();
});

test("a file whose deletion is staged has HEAD's lines as its staged diff removes them", () => {
  const deleted: Read = {
    hunks: [
      {
        oldStart: 1,
        newStart: 0,
        lines: [{ kind: "removed", text: "a", newline: true, runs: [] }],
      },
    ],
    contents: [],
    review: numbering,
  };

  expect(versionsOf(unchanged([]), deleted)).toStrictEqual({ head: ["a"], worktree: [] });
});

test("a version of a file has none of its lines known where the diff that has them numbers none, as where it's a binary file", () => {
  const staged = adding(["a"]);
  const unstaged = unchanged(["a"]);

  expect(versionsOf(without(unstaged, "unstaged"), staged)).toStrictEqual({
    head: [],
    worktree: null,
  });
  expect(versionsOf(unstaged, without(staged, "staged"))).toStrictEqual({
    head: null,
    worktree: ["a"],
  });
});

// A diff not read yet.
function notRead(): Read | undefined {
  return undefined;
}

test("a file's versions aren't known until both its diffs are read with how the review numbers their lines", () => {
  const read = unchanged([]);
  const { review: _, ...withoutReview } = read;

  const unknown = { head: undefined, worktree: undefined };

  expect(versionsOf(notRead(), read)).toStrictEqual(unknown);
  expect(versionsOf(read, notRead())).toStrictEqual(unknown);
  expect(versionsOf(withoutReview, read)).toStrictEqual(unknown);
  expect(versionsOf(read, withoutReview)).toStrictEqual(unknown);
});
