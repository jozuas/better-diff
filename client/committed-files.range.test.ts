import * as fc from "fast-check";
import { expect, test } from "vitest";

import { comparisonOf, feature, selectedCommit, selectedRange } from "../test/compared";
import { committedOf } from "./committed-files";
import type { Narrowing } from "./committed-files";

const all: Narrowing = { kind: "all" };
const newOnBase: Narrowing = { kind: "newOnBase" };
const inCommit: Narrowing = { kind: "commit", group: "commits", commit: selectedCommit() };

const inRange: Narrowing = {
  kind: "range",
  selected: { group: "commits", anchor: "3333cccc4444", reached: "1111aaaa2222" },
  commits: selectedRange(),
};

const sinceReview: Narrowing = {
  kind: "sinceReview",
  reviewed: { tree: "7777aaaa", sent: 1_700_000_000_000 },
  from: "7777aaaa",
  now: "8888bbbb",
};

test.each([
  ["fix-login since origin/main \u00B7 2 commits", all, {}],
  ["fix-login since origin/main \u00B7 1 commit", all, { ahead: 1 }],
  ["New on origin/main since fix-login \u00B7 1 commit", newOnBase, {}],
  ["New on origin/main since fix-login \u00B7 12 commits", newOnBase, { behind: 12 }],
  ["feature since origin/main \u00B7 2 commits", all, { head: feature }],
  ["New on origin/main since feature \u00B7 1 commit", newOnBase, { head: feature }],
])(
  "the committed files' view says %j above them, of the commits they're the files of",
  (range, narrowing, given) => {
    expect(committedOf(comparisonOf(given), narrowing, [])).toHaveProperty("range", range);
  },
);

test.each([
  ["a commit is selected, whose bar says it", inCommit, {}],
  ["a range of commits is selected, whose bar says it", inRange, {}],
  ["what changed since the last review is, whose bar says it", sinceReview, {}],
  ["the head has no commits the base hasn't", all, { ahead: 0 }],
  ["the base has no commits the head hasn't", newOnBase, { behind: 0 }],
  ["there's no base", all, { base: null }],
  ["there's no base for anything to be new on", newOnBase, { base: null }],
  ["the two have no common history", all, { mergeBase: null }],
  ["the two have no common history for anything to be new since", newOnBase, { mergeBase: null }],
])(
  "the committed files' view says nothing above them of their commits while %s",
  (_, narrowing, given) => {
    expect(committedOf(comparisonOf(given), narrowing, []).range).toBeUndefined();
  },
);

// A branch's name, which git lets have no space.
const branchName = fc.stringMatching(/^\S+$/u);

test("what the view says above the head's changes is never what it says above what's new on the base, whatever the two are called and however many commits each has", () => {
  fc.assert(
    fc.property(
      branchName,
      branchName,
      fc.integer({ min: 1 }),
      fc.integer({ min: 1 }),
      (headName, baseName, ahead, behind) => {
        const comparison = comparisonOf({
          head: { ...feature, name: headName },
          base: { ...feature, name: baseName },
          ahead,
          behind,
        });

        expect(committedOf(comparison, all, []).range).not.toBe(
          committedOf(comparison, newOnBase, []).range,
        );
      },
    ),
  );
});
