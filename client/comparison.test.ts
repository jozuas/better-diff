import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { comparedCommit, comparisonOf, feature, fixLogin } from "../test/compared";
import {
  barNames,
  comparesBy,
  compareTargets,
  forgotten,
  headOf,
  isSwapped,
  ofWorktree,
  swapped,
} from "./comparison";
import type { Picked } from "./comparison";

const unborn = { name: "new-branch", ref: "refs/heads/new-branch", commit: null };

test("the head is the one picked, or else the worktree", () => {
  expect(headOf(comparisonOf())).toBe(fixLogin);
  expect(headOf(comparisonOf({ head: feature }))).toBe(feature);
});

test.each([
  [
    "the worktree as the base, and the default base as the head",
    comparisonOf(),
    { base: "worktree", head: "default" },
  ],
  [
    "the worktree as the base though HEAD is detached, never the commit it's at",
    comparisonOf({ worktree: comparedCommit("1234abcd") }),
    { base: "worktree", head: "default" },
  ],
  [
    "branches and commits picked as they're picked",
    comparisonOf({
      head: feature,
      base: comparedCommit("9876fedc"),
      picked: { base: "9876fedc", head: "refs/heads/feature" },
    }),
    { base: "refs/heads/feature", head: "9876fedc" },
  ],
])("swapping picks %s", (_, comparison, picked) => {
  expect(swapped(comparison)).toStrictEqual(picked);
});

test("swaps nothing without a base to swap with", () => {
  expect(swapped(comparisonOf({ base: null }))).toBeUndefined();
});

// What a tab picks of the two: a branch, or a commit, or what it starts with.
const pickable = fc.constantFrom("refs/heads/feature", "refs/remotes/origin/main", "9876fedc");

const base = fc.oneof(fc.constant("default"), pickable);

test("the two are swapped while the worktree is the base, or the default base the head, as only swapping them picks, and else not", () => {
  fc.assert(
    fc.property(base, pickable, (picked, head) => {
      expect(isSwapped({ base: picked, head: "worktree" })).toBe(false);
      expect(isSwapped({ base: picked, head })).toBe(false);
      expect(isSwapped({ base: "worktree", head: picked })).toBe(true);
      expect(isSwapped({ base: head, head: "default" })).toBe(true);
    }),
  );
});

test("the branch checked out is compared again with the base it was compared with before the two were swapped, or another head was picked", () => {
  fc.assert(
    fc.property(base, pickable, (picked, head) => {
      const own = { base: picked, head: "worktree" };

      expect(ofWorktree(own)).toStrictEqual(own);
      expect(ofWorktree({ base: picked, head })).toStrictEqual(own);
      expect(ofWorktree({ base: "worktree", head: picked })).toStrictEqual(own);
    }),
  );
  expect(ofWorktree({ base: "refs/heads/feature", head: "default" })).toStrictEqual({
    base: "default",
    head: "worktree",
  });
});

test.each([
  [
    "the base and then the worktree's branch",
    comparisonOf(),
    { base: "origin/main", head: "fix-login", unrelated: false },
  ],
  [
    "the head picked in the worktree's place",
    comparisonOf({ head: feature }),
    { base: "origin/main", head: "feature", unrelated: false },
  ],
  [
    "a detached HEAD by its short hash",
    comparisonOf({ worktree: comparedCommit("1234abcd9") }),
    { base: "origin/main", head: "1234abc", unrelated: false },
  ],
  [
    "no base where there's none",
    comparisonOf({ base: null, mergeBase: null }),
    { base: "No base", head: "fix-login", unrelated: false },
  ],
  [
    "two without common history as unrelated",
    comparisonOf({ mergeBase: null }),
    { base: "origin/main", head: "fix-login", unrelated: true },
  ],
  [
    "the branch alone while HEAD has no commit",
    comparisonOf({ worktree: unborn, mergeBase: null }),
    { base: undefined, head: "new-branch", unrelated: false },
  ],
])("the bar names %s", (_, comparison, names) => {
  expect(barNames(comparison)).toStrictEqual(names);
});

// What the keys do, with what they told of.
function targetsOf(comparison: Parameters<typeof compareTargets>[0]) {
  const onPicking = vi.fn<(picking: "base" | "head") => void>();
  const onPick = vi.fn<(picked: Picked) => void>();

  return { onPicking, onPick, targets: compareTargets(comparison, onPicking, onPick) };
}

test("a key opens the picker of the one it names", () => {
  const { onPicking, onPick, targets } = targetsOf(comparisonOf());

  expect(targets.pick("head")).toBe(true);
  expect(targets.pick("base")).toBe(true);
  expect(onPicking.mock.calls).toStrictEqual([["head"], ["base"]]);
  expect(onPick).not.toHaveBeenCalled();
});

test("a key swaps the two", () => {
  const { onPicking, onPick, targets } = targetsOf(comparisonOf());

  expect(targets.swap()).toBe(true);
  expect(onPicking).not.toHaveBeenCalled();
  expect(onPick.mock.calls).toStrictEqual([[{ base: "worktree", head: "default" }]]);
});

test("a picker opens without a base, which leaves nothing to swap", () => {
  const { onPicking, onPick, targets } = targetsOf(comparisonOf({ base: null }));

  expect(targets.swap()).toBe(false);
  expect(onPick).not.toHaveBeenCalled();
  expect(targets.pick("base")).toBe(true);
  expect(onPicking.mock.calls).toStrictEqual([["base"]]);
});

test.each([
  ["until the comparison is read", undefined],
  ["while HEAD has no commit", comparisonOf({ worktree: unborn })],
])("the keys open no picker and swap nothing %s", (_, comparison) => {
  const { onPicking, onPick, targets } = targetsOf(comparison);

  expect(targets.pick("base")).toBe(false);
  expect(targets.pick("head")).toBe(false);
  expect(targets.swap()).toBe(false);
  expect(onPicking).not.toHaveBeenCalled();
  expect(onPick).not.toHaveBeenCalled();
});

const swappedBase = { base: "worktree", head: "default" };

test("the keys pick what's compared, and swap the two, or swap them back, exactly while they say they do", () => {
  for (const comparison of [
    undefined,
    comparisonOf(),
    comparisonOf({ base: null }),
    comparisonOf({ worktree: unborn }),
    comparisonOf({ picked: swappedBase }),
    comparisonOf({ base: null, picked: swappedBase }),
  ]) {
    const { targets } = targetsOf(comparison);
    const { picks, ...swaps } = comparesBy(comparison);

    expect(picks).toBe(targets.pick("base"));
    expect(Object.values(swaps).filter(Boolean)).toHaveLength(Number(targets.swap()));
  }

  expect(comparesBy(comparisonOf())).toMatchObject({ swaps: true });
  expect(comparesBy(comparisonOf({ picked: swappedBase }))).toMatchObject({ swapsBack: true });
});

const pickedBoth = { base: "refs/remotes/origin/main", head: "refs/heads/feature" };

test("a tab keeps picked what the comparison was read of, as read", () => {
  expect(
    forgotten(comparisonOf({ head: feature, picked: pickedBoth }), pickedBoth),
  ).toBeUndefined();
  expect(forgotten(comparisonOf(), { base: "default", head: "worktree" })).toBeUndefined();
});

test("a tab keeps what it picked until the comparison is read", () => {
  expect(forgotten(undefined, pickedBoth)).toBeUndefined();
});

test.each([
  ["a base", { base: "default", head: "refs/heads/feature" }],
  ["a head", { base: "refs/remotes/origin/main", head: "worktree" }],
  ["both", { base: "default", head: "worktree" }],
])("a tab forgets %s the comparison was read without", (_, kept) => {
  expect(forgotten(comparisonOf({ picked: kept }), pickedBoth)).toStrictEqual(kept);
});
