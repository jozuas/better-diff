import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branch, lastReviews, reviewedWorktree } from "../test/review-parts";
import { reviewedLastOn, reviewedNext } from "./last-reviewed";
import type { LastReviews } from "./last-reviewed";

const reviewed = { tree: "7777aaaa", sent: 1000 };
const later = { tree: "8888bbbb", sent: 2000 };
const fix = "refs/heads/fix-login";
const typo = "refs/heads/typo";

// What's kept of each branch alone but the one given.
function ofOthers({ reviewedOn = {} }: LastReviews, but: string | null): [string, unknown][] {
  return Object.entries(reviewedOn)
    .filter(([each]) => each !== but)
    .toSorted(([one], [other]) => one.localeCompare(other));
}

test("a worktree reviewed on a branch, or while none is checked out, or none that could be kept, is the last there, and what's kept of the other branches stays", () => {
  const last = fc.oneof(reviewedWorktree, fc.constant("none" as const));

  fc.assert(
    fc.property(lastReviews, fc.option(branch), last, (kept, on, now) => {
      const next = reviewedNext(kept, on, now);

      expect(reviewedLastOn(next, on)).toStrictEqual(now);
      expect(ofOthers(next, on)).toStrictEqual(ofOthers(kept, on));
    }),
  );
});

test("a worktree reviewed that's kept without a branch counts for whichever is checked out, unless that has a later one, until one of them keeps it", () => {
  const kept = { reviewed, reviewedOn: { [typo]: later } };
  const now = reviewedNext(kept, fix, reviewedLastOn(kept, fix));

  expect([fix, typo, null].map((on) => reviewedLastOn(kept, on))).toStrictEqual([
    reviewed,
    later,
    reviewed,
  ]);
  expect([fix, typo, "refs/heads/main", null].map((on) => reviewedLastOn(now, on))).toStrictEqual([
    reviewed,
    later,
    "none",
    "none",
  ]);
  expect(reviewedLastOn({ reviewed: later, reviewedOn: { [fix]: reviewed } }, fix)).toBe(later);
});

test("the worktrees of the 16 branches reviewed last are kept", () => {
  const branches = Array.from({ length: 17 }, (_, at) => `refs/heads/b${at}`);

  const each = branches.map((name, at) => [name, { tree: "7777aaaa", sent: 100 - at }] as const);

  const { reviewedOn } = reviewedNext(
    { reviewedOn: Object.fromEntries(each) },
    "refs/heads/b3",
    later,
  );

  expect(Object.keys({ ...reviewedOn }).toSorted()).toStrictEqual(branches.slice(0, 16).toSorted());
});
