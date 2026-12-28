import { expect, test } from "vitest";

import { hunkOf } from "../test/hunk-lines";
import { kinshipOf, knownAs } from "./same-hunks";
import type { HunkAt, KnownHunks } from "./same-hunks";

// A hunk that adds a line, by its text, after the first of two unchanged lines.
function adding(oldStart: number, newStart: number, text: string) {
  return hunkOf(oldStart, newStart, [" over", `+${text}`, " under"]);
}

test("a hunk stays the one before with its lines as lines are added above it in the worktree, whichever others have the same lines", () => {
  const before = [adding(10, 10, "a"), adding(50, 51, "a"), adding(90, 92, "a")];
  const now = [adding(10, 10, "a"), adding(50, 60, "a"), adding(90, 101, "a")];

  expect(kinshipOf(before, now)).toStrictEqual({
    origins: [0, 1, 2].map((index) => ({ index, same: true })),
    nearest: new Map(),
  });
});

test("a hunk stays the one before with its lines as another above it is staged, whichever others have the same lines", () => {
  const before = [adding(10, 10, "a"), adding(50, 51, "a"), adding(90, 92, "a")];
  const now = [adding(51, 51, "a"), adding(91, 92, "a")];

  expect(kinshipOf(before, now)).toStrictEqual({
    origins: [1, 2].map((index) => ({ index, same: true })),
    nearest: new Map([[0, 0]]),
  });
});

test("where as many hunks start where they did in either version, each is the one that started where it does in the old one, which a change to the worktree leaves as it was", () => {
  const before = [adding(1, 10, "a"), adding(31, 40, "b")];

  expect(kinshipOf(before, [adding(31, 10, "c")]).origins).toStrictEqual([
    { index: 1, same: false },
  ]);
});

test("a hunk that starts elsewhere in both versions is the one before with its lines, where no other has them", () => {
  const before = [adding(10, 10, "a"), adding(50, 51, "b"), adding(90, 92, "c")];

  expect(kinshipOf(before, [adding(10, 10, "a"), adding(60, 71, "b")]).origins).toStrictEqual([
    { index: 0, same: true },
    { index: 1, same: true },
  ]);
  expect(kinshipOf(before, [adding(60, 71, "b"), adding(100, 115, "b")]).origins).toStrictEqual([
    undefined,
    undefined,
  ]);
  expect(
    kinshipOf([adding(50, 51, "b"), adding(90, 92, "b")], [adding(60, 71, "b")]).origins,
  ).toStrictEqual([undefined]);
});

test("a hunk is the one before with its lines, rather than the one that was where it is now", () => {
  const before = [adding(10, 10, "a"), adding(50, 51, "b")];

  expect(kinshipOf(before, [adding(10, 12, "b"), adding(80, 83, "c")])).toStrictEqual({
    origins: [{ index: 1, same: true }, undefined],
    nearest: new Map([[0, 0]]),
  });
});

// Whether a hunk is known the same, with the same lines, once the line it adds is changed.
function isSame(change: Partial<HunkAt["lines"][number]>): boolean | undefined {
  const hunk = adding(1, 1, "a");
  const lines = hunk.lines.map((line) => (line.kind === "added" ? { ...line, ...change } : line));

  return kinshipOf([hunk], [{ ...hunk, lines }]).origins[0]?.same;
}

test("a hunk has the same lines while each is of the same kind, has the same text and ends the same, however it's coloured", () => {
  expect(isSame({ runs: [[1, "string"]] })).toBe(true);
  expect(isSame({ text: "b" })).toBe(false);
  expect(isSame({ newline: false })).toBe(false);
  expect(isSame({ kind: "context" })).toBe(false);
});

test("a hunk whose lines change is still the one that had some of the lines of the version kept that it has, the first of them where it takes in others", () => {
  const before = [
    hunkOf(10, 10, [" a", "+b", " c"]),
    hunkOf(20, 21, [" d", "-e", " f"]),
    hunkOf(40, 40, [" g", "+h", " i"]),
  ];

  const now = [
    hunkOf(8, 8, [" y", "+z", " a", " c"]),
    hunkOf(22, 23, [" f", "+w", " x"]),
    hunkOf(40, 42, [" g", "+h", " i"]),
  ];

  const merged = [hunkOf(11, 11, [" c", ...Array.from({ length: 9 }, () => " x"), "-d"])];

  expect(kinshipOf(before, now)).toStrictEqual({
    origins: [
      { index: 0, same: false },
      { index: 1, same: false },
      { index: 2, same: true },
    ],
    nearest: new Map(),
  });
  expect(kinshipOf(before, merged)).toStrictEqual({
    origins: [{ index: 0, same: false }],
    nearest: new Map([
      [1, 0],
      [2, 0],
    ]),
  });
});

test("the lines a hunk had of the version kept are those it has none of only in the other", () => {
  const added = Array.from({ length: 30 }, () => "+z");
  const removed = Array.from({ length: 30 }, () => "-z");

  expect(
    kinshipOf(
      [adding(1, 1, "a"), hunkOf(10, 11, [" b", ...added])],
      [adding(1, 1, "a"), adding(30, 31, "c")],
    ),
  ).toStrictEqual({ origins: [{ index: 0, same: true }, undefined], nearest: new Map([[1, 0]]) });
  expect(
    kinshipOf(
      [adding(1, 1, "a"), adding(5, 6, "a"), hunkOf(40, 42, [" b", ...removed])],
      [adding(9, 1, "a"), adding(13, 6, "a"), adding(70, 62, "c")],
    ).origins,
  ).toStrictEqual([{ index: 0, same: true }, { index: 1, same: true }, undefined]);
});

test("the hunk nearest to one that's gone is the one with the fewest lines between, whichever starts nearer, and of two as near, the one before it", () => {
  const long = hunkOf(1, 1, ["+a", ...Array.from({ length: 28 }, () => " b")]);
  const gone = adding(40, 41, "a");

  expect(kinshipOf([gone], [long, adding(60, 61, "b")]).nearest).toStrictEqual(new Map([[0, 0]]));
  expect(kinshipOf([gone], [long, adding(50, 51, "b")]).nearest).toStrictEqual(new Map([[0, 1]]));
  expect(kinshipOf([gone], [adding(30, 30, "c"), adding(50, 51, "b")]).nearest).toStrictEqual(
    new Map([[0, 0]]),
  );
  expect(kinshipOf([gone], [])).toStrictEqual({ origins: [], nearest: new Map() });
});

const none: KnownHunks = { prefix: "x", count: 0, hunks: [], gone: new Map() };

test("a hunk is known by the same while its lines are, by another name once they're others, and one that's new by what none was", () => {
  const first = knownAs(none, { origins: [undefined, undefined, undefined], nearest: new Map() });
  const [one, two, three] = first.hunks;

  expect(first.hunks).toStrictEqual(["x1", "x2", "x3"].map((name) => ({ key: name, name })));

  const next = knownAs(first, {
    origins: [undefined, { index: 0, same: true }, { index: 2, same: false }],
    nearest: new Map([[1, 2]]),
  });

  expect(next.hunks).toStrictEqual([
    { key: "x4", name: "x4" },
    one,
    { key: three?.key, name: "x5" },
  ]);
  expect(next.gone).toStrictEqual(new Map([[two?.key, 2]]));

  const last = knownAs(next, { origins: [undefined], nearest: new Map([[0, 0]]) });

  expect(last.hunks).toStrictEqual([{ key: "x6", name: "x6" }]);
  expect(last.gone).toStrictEqual(new Map([["x4", 0]]));
});
