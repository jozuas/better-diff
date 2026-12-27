import { expect, test } from "vitest";

import type { LineChange } from "../shared/placing";
import { hunkOf } from "../test/hunk-lines";
import { numberLines } from "./lines";
import { quotesAll, quotesUnder } from "./quoted-lines";

// The lines something was on, those that have changed since marked as a diff marks them.
function was(...lines: string[]): LineChange["was"] {
  return lines.map((line) => ({ text: line.slice(1), isKept: !line.startsWith("-") }));
}

// How many of the lines it was on are quoted with what shows under the last of the diff's lines, marked
// as git marks them.
function quotedUnder(lines: LineChange["was"], ...diff: string[]): number {
  return quotesUnder(numberLines(hunkOf(1, 1, diff)), diff.length - 1)(lines).length;
}

test.each([[" a", "-\told é", "+new"], ["-\told é", "-more", "+new", "+newer"], ["-\told é"]])(
  "a line that's changed isn't quoted with what shows under what's in its place where the diff removes it over that",
  (...diff) => {
    expect(quotedUnder(was("-\told é"), ...diff)).toBe(0);
  },
);

test.each([
  [" a", " new"],
  [" a", "-other", "+new"],
  ["-\told é", " between", "-other", "+new"],
  [" \told é", "+new"],
  ["+\told é"],
  [],
])(
  "a line that's changed is quoted where the diff doesn't remove it there, as once what changed it is committed",
  (...diff) => {
    expect(quotedUnder(was("-\told é"), ...diff)).toBe(1);
  },
);

const several = was(" kept", "-old", "-older");

test.each([
  [" kept", "-old", "-older", "+new"],
  ["+kept", "-old", "-older", "+new"],
])(
  "several lines aren't quoted where the diff has each of them over the last, in their order, those kept as kept",
  (...diff) => {
    expect(quotedUnder(several, ...diff)).toBe(0);
  },
);

test.each([
  ["-kept", "-old", "-older", "+new"],
  [" kept", "-older", "-old", "+new"],
  ["-old", "-older", "+new"],
  [" kept", "-older", "+new"],
])("several lines are quoted, all of them, where the diff doesn't have each there", (...diff) => {
  expect(quotedUnder(several, ...diff)).toBe(3);
});

test("each of several lines that say the same is one of the diff's", () => {
  expect(quotedUnder(was("-old", "-old"), " kept", "-old", "+new")).toBe(2);
  expect(quotedUnder(was("-old", "-old"), "-old", "-old", "+new")).toBe(0);
});

test("a line that's changed is quoted where what's in its place is long, so that the diff has it far over the card", () => {
  const added = Array.from({ length: 8 }, (_, index) => `+${index}`);

  expect(quotedUnder(was(" kept", "-old"), " kept", "-old", ...added)).toBe(0);
  expect(quotedUnder(was("-old"), "-old", ...added, "+more")).toBe(1);
});

test("what shows where there's no diff over it quotes all the lines it was on, and what quotes any quotes them as they were", () => {
  const lines = was("-old", " kept");

  expect(quotesAll(lines)).toBe(lines);
  expect(quotesUnder([], 0)(lines)).toBe(lines);
});
