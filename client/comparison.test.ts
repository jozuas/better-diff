import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { compared, comparedCommit, comparisonOf, feature, fixLogin } from "../test/compared";
import { barNames, compareTargets, forgotten, headOf, shownGroups, swapped } from "./comparison";
import type { Picked } from "./comparison";

const unborn = { name: "new-branch", ref: "refs/heads/new-branch", commit: null };

test("the head is the one picked, or else the worktree", () => {
  expect(headOf(comparisonOf())).toBe(fixLogin);
  expect(headOf(comparisonOf({ head: feature }))).toBe(feature);
});

test.each([
  [
    "the worktree's branch as committed",
    comparisonOf(),
    { base: "refs/heads/fix-login", head: "refs/remotes/origin/main" },
  ],
  [
    "a branch picked as the head",
    comparisonOf({ head: feature }),
    { base: "refs/heads/feature", head: "refs/remotes/origin/main" },
  ],
  [
    "commits by their hashes",
    comparisonOf({ head: comparedCommit("1234abcd"), base: comparedCommit("9876fedc") }),
    { base: "1234abcd", head: "9876fedc" },
  ],
  [
    "a detached HEAD by its commit",
    comparisonOf({ worktree: comparedCommit("1234abcd") }),
    { base: "1234abcd", head: "refs/remotes/origin/main" },
  ],
])("swapping picks %s as the base, and the base as the head", (_, comparison, picked) => {
  expect(swapped(comparison)).toStrictEqual(picked);
});

test("swaps nothing without a base to swap with", () => {
  expect(swapped(comparisonOf({ base: null }))).toBeUndefined();
});

test("swapping the two swapped picks each as it was", () => {
  fc.assert(
    fc.property(compared, compared, (one, other) => {
      const there = swapped(comparisonOf({ head: one, base: other }));
      const back = swapped(comparisonOf({ head: other, base: one }));

      expect(back).toStrictEqual({ base: there?.head, head: there?.base });
    }),
  );
});

test.each([
  [
    "the worktree's and the committed files",
    comparisonOf(),
    ["modified", "untracked", "staged", "committed"],
  ],
  [
    "only the worktree's while HEAD has no commit",
    comparisonOf({ worktree: unborn }),
    ["modified", "untracked", "staged"],
  ],
  ["only the committed files of another head", comparisonOf({ head: feature }), ["committed"]],
])("the sidebar has the groups of %s", (_, comparison, names) => {
  expect(shownGroups(comparison)).toStrictEqual(names);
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
  expect(onPick.mock.calls).toStrictEqual([
    [{ base: "refs/heads/fix-login", head: "refs/remotes/origin/main" }],
  ]);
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

const bothPicked = comparisonOf({ head: feature, basePicked: true });
const pickedBoth = { base: "refs/remotes/origin/main", head: "refs/heads/feature" };

test.each([
  ["what the repository still has, branches", bothPicked, pickedBoth],
  [
    "what the repository still has, commits",
    comparisonOf({
      head: comparedCommit("1234abcd"),
      base: comparedCommit("9876fedc"),
      basePicked: true,
    }),
    { base: "9876fedc", head: "1234abcd" },
  ],
  ["nothing picked", comparisonOf(), { base: null, head: null }],
])("a tab keeps picked %s", (_, comparison, picked) => {
  expect(forgotten(comparison, picked)).toBeUndefined();
});

test("a tab keeps what it picked until the comparison is read", () => {
  expect(forgotten(undefined, pickedBoth)).toBeUndefined();
});

test.each([
  [
    "a base the repository no longer has, for the default one",
    comparisonOf({ head: feature }),
    { base: null, head: "refs/heads/feature" },
  ],
  [
    "a head the repository no longer has, or the branch checked out, for the worktree",
    comparisonOf({ basePicked: true }),
    { base: "refs/remotes/origin/main", head: null },
  ],
  ["both, where the repository has neither", comparisonOf(), { base: null, head: null }],
  [
    "a base picked where the comparison has none",
    comparisonOf({ head: feature, base: null, basePicked: true }),
    { base: null, head: "refs/heads/feature" },
  ],
])("a tab forgets %s", (_, comparison, kept) => {
  expect(forgotten(comparison, pickedBoth)).toStrictEqual(kept);
});
