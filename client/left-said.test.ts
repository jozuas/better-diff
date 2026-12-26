import * as fc from "fast-check";
import { expect, test } from "vitest";

import { leftSaid } from "./left-said";
import type { LeftWords } from "./left-said";

const reasons = ["gone", "unread", "outside"] as const;

type Why = (typeof reasons)[number];

const words: LeftWords<Why> = {
  gone: ["its line is gone", "their lines are gone"],
  unread: ["its diffs are unread", "their diffs are unread"],
  outside: ["it's outside", "they're outside"],
};

test("the comments that weren't sent are said by why, in the reasons' order, one or several", () => {
  expect(leftSaid(["outside", "gone", "outside"], reasons, words)).toStrictEqual([
    "1 comment wasn't, as its line is gone.",
    "2 comments weren't, as they're outside.",
  ]);
  expect(leftSaid([], reasons, words)).toStrictEqual([]);
});

test("every comment that wasn't sent is counted, once, whatever order they're in", () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom(...reasons)), (left) => {
      const said = leftSaid(left, reasons, words);

      const counts = said.map((each) => Number(each.slice(0, each.indexOf(" "))));

      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(left.length);
      expect(leftSaid(left.toReversed(), reasons, words)).toStrictEqual(said);
    }),
  );
});
