import * as fc from "fast-check";
import { expect, test } from "vitest";

import { lineAt } from "../test/line-at";
import { uniqueLines } from "../test/line-texts";
import { followed, nearbyOf, squeezed } from "./following";
import type { Followed } from "./following";
import type { Anchor } from "./review";

// What's kept with a comment on the line at the index of the lines, once its version's read.
function keptWith(lines: readonly string[], index: number): Anchor {
  return { ...lineAt(lines, index).anchor, nearby: nearbyOf(lines.map(squeezed), index) };
}

// Where the line at the index of the lines is among those they've changed to.
function follow(lines: readonly string[], index: number, now: readonly string[]): Followed {
  return followed(keptWith(lines, index), index + 1, now.map(squeezed));
}

// The numbers from the first to the last.
function numbers(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, at) => first + at);
}

// A version's lines, each with text no other has, one of them commented on, and the version they've
// changed to: some of them, and others among them.
const changedLines = uniqueLines("line", { minLength: 1 }).chain((lines) =>
  fc.record({
    lines: fc.constant(lines),
    at: fc.nat(lines.length - 1),
    now: fc
      .array(fc.tuple(fc.boolean(), uniqueLines("added", { maxLength: 3 })), {
        minLength: lines.length,
        maxLength: lines.length,
      })
      .map((changes) =>
        changes.flatMap(([isKept, added], index) => [
          ...(isKept ? [lines[index] ?? ""] : []),
          ...added.map((text) => `${String(index)} ${text}`),
        ]),
      ),
  }),
);

// Where each of the lines, whose text no other has, is among those now, and what the one at the index is
// between there.
function expectedIn(lines: readonly string[], at: number, now: readonly string[]): Followed {
  const numbered = new Map(now.map((text, index) => [text, index + 1]));
  const each = lines.map((line) => numbered.get(line));

  return {
    line: each[at],
    above: each.slice(0, at),
    below: each.slice(at + 1),
    between: {
      before: Math.max(0, ...each.slice(0, at).filter((line) => line !== undefined)),
      after: Math.min(now.length + 1, ...each.slice(at + 1).filter((line) => line !== undefined)),
    },
  };
}

test("a line whose text no other has is followed to the line with it, and each kept with it to its own, and is between the nearest of those either side of it, or the ends of the file", () => {
  fc.assert(
    fc.property(changedLines, ({ lines, at, now }) => {
      expect(follow(lines, at, now)).toStrictEqual(expectedIn(lines, at, now));
    }),
  );
});

const fewLines = fc.array(fc.constantFrom("a", "b", "}", ""), { minLength: 1, maxLength: 8 });

// How many lines two versions have in common, at most, in the order both have them in.
function commonOf([first, ...rest]: readonly string[], others: readonly string[]): number {
  if (first === undefined) {
    return 0;
  }

  const at = others.indexOf(first);
  const without = commonOf(rest, others);

  return at === -1 ? without : Math.max(without, 1 + commonOf(rest, others.slice(at + 1)));
}

// Each of the lines that's among those now, by its text, and its number there.
function thereIn(lines: readonly string[], at: number, now: readonly string[]) {
  const { above, line, below } = follow(lines, at, now);

  return [...above, line, ...below].flatMap((number, index) =>
    number === undefined ? [] : [{ text: lines[index], number }],
  );
}

test("as many of a version's lines are found in another as the two have in common, each with its text, and in their order, whichever have the same", () => {
  fc.assert(
    fc.property(fewLines, fc.nat(), fewLines, (lines, picked, now) => {
      const there = thereIn(lines, picked % lines.length, now);
      const found = there.map(({ number }) => number);

      expect(there).toHaveLength(commonOf(lines, now));
      expect(found).toStrictEqual([...new Set(found)].toSorted((one, other) => one - other));
      expect(there.map(({ text }) => text)).toStrictEqual(found.map((number) => now[number - 1]));
    }),
  );
});

test("a line is on itself while its version hasn't changed, whichever others have its text", () => {
  fc.assert(
    fc.property(fewLines, fc.nat(), (lines, picked) => {
      const at = picked % lines.length;

      expect(follow(lines, at, lines).line).toBe(at + 1);
      expect(followed(lineAt(lines, at).anchor, at + 1, lines).line).toBe(at + 1);
    }),
  );
});

test("of lines as many of those kept are, they're the ones closest together, and then the ones nearest where they were", () => {
  expect(follow(["a", "b"], 1, ["b", "a", "x", "b", "b"]).line).toBe(4);
  expect(follow(["a", "b"], 1, ["a", "x", "b", "a", "b"]).line).toBe(5);
  expect(follow(["a"], 0, ["x", "a", "x", "a"]).line).toBe(2);
  expect(follow(["x", "y", "a"], 2, ["a", "z", "z", "a"]).line).toBe(4);
  expect(follow(["x", "y", "a", "z"], 2, ["a", "x", "x", "x", "a"]).line).toBe(5);
});

test("of two lines with a line's text as near where it was, it's the first", () => {
  expect(follow(["x", "a"], 1, ["a", "y", "a"]).line).toBe(1);
});

// How many lines are kept before a line, and after it, and how far one is followed.
const reach = 150;
const farthest = 2000;

// More lines than are kept either side of one, each with its own text, the middle one's index among
// them, and what's kept with that.
const many = numbers(1, 2 * reach + 101).map((number) => `line ${String(number)}`);
const middle = reach + 50;
const inMiddle = keptWith(many, middle);

test("as many lines as tell a comment's place are kept with it either side, each as four characters", () => {
  const { nearby } = inMiddle;

  expect(nearby?.before).toHaveLength(4 * reach);
  expect(nearby?.after).toHaveLength(4 * reach);
  expect(nearby).toStrictEqual(nearbyOf(many.slice(50, -50).map(squeezed), reach));
  expect(nearbyOf(["a", "", "b", "function f(){", "é😀"], 2)).toStrictEqual({
    before: "hBAAAAAA",
    after: "j34MX9y6",
  });
});

// What the middle line's between once the lines are those.
function middleIn(now: readonly string[]): Followed["between"] {
  return followed(inMiddle, middle + 1, now.map(squeezed)).between;
}

test("a line whose version had more lines than are kept with it is taken to have been changed to one line, where none on a side of it are left, by where those on the other are, or by its number", () => {
  const others = numbers(1, 300).map((number) => `other ${String(number)}`);

  expect(middleIn([...many.slice(0, 60), "x", "x", "x"])).toStrictEqual({ before: 60, after: 62 });
  expect(middleIn(["x", "x", "x", ...many.slice(-60)])).toStrictEqual({ before: 2, after: 4 });
  expect(middleIn(others)).toStrictEqual({ before: middle, after: middle + 2 });
});

test("a line whose version had more lines than are kept with it is between lines there, or the ends of the file, once its number's past those", () => {
  expect(middleIn(many.slice(0, 60))).toStrictEqual({ before: 60, after: 61 });
  expect(middleIn(many.slice(-60))).toStrictEqual({ before: 0, after: 1 });
  expect(middleIn(["x", "x", "x"])).toStrictEqual({ before: 2, after: 4 });
  expect(middleIn([])).toStrictEqual({ before: 0, after: 1 });
});

test("a line kept without more than the lines next to it, as from before more were, is followed by those", () => {
  const { anchor } = lineAt(["a", "b", "c", "d", "e"], 2);

  expect(followed(anchor, 3, ["x", "a", "b", "y", "z", "d", "e"])).toStrictEqual({
    line: undefined,
    above: [2, 3],
    below: [6, 7],
    between: { before: 3, after: 6 },
  });
  expect(followed(anchor, 3, ["x", "x", "b", "y", "z"]).between).toStrictEqual({
    before: 3,
    after: 5,
  });
});

// So many lines, each with text no other has.
function linesNamed(name: string, count: number): string[] {
  return numbers(1, count).map((number) => `${name} ${String(number)}`);
}

// Where a line with the one number is once it has the other, and every line before it is another.
function onceMoved(from: number, to: number): number | undefined {
  const lines = [...linesNamed("removed", from - 1), "a"];

  return follow(lines, from - 1, [...linesNamed("added", to - 1), "a"]).line;
}

test("a line is found up to as far from where it was as versions are aligned, either way", () => {
  const near = 2;
  const far = near + farthest;

  expect(onceMoved(near, far)).toBe(far);
  expect(onceMoved(near, far + 1)).toBeUndefined();
  expect(onceMoved(far, near)).toBe(near);
  expect(onceMoved(far, near - 1)).toBeUndefined();
});

// Which of the lines now, by its number among them, the one at the index is, with so many others before
// them, and before those they were.
function followUnder(count: number, lines: readonly string[], at: number, now: readonly string[]) {
  const { line } = follow([...linesNamed("removed", count), ...lines], count + at, [
    ...linesNamed("added", count),
    ...now,
  ]);

  return line === undefined ? undefined : line - count;
}

test("a line is on the same of the lines with its text however far down its file they all are", () => {
  fc.assert(
    fc.property(fewLines, fc.nat(), fewLines, (lines, picked, now) => {
      const at = picked % lines.length;

      expect(followUnder(farthest + reach, lines, at, now)).toBe(
        followUnder(reach, lines, at, now),
      );
    }),
    { numRuns: 30 },
  );
});

test("a line is looked for once in each version", () => {
  const anchor = keptWith(many, middle);
  const now = ["a"];

  expect(followed(anchor, 1, now)).toBe(followed(anchor, 1, now));
  expect(followed(anchor, 9, now)).not.toBe(followed(anchor, 1, now));
  expect(followed(anchor, 1, ["a"])).not.toBe(followed(anchor, 1, now));
});
