import { expect, test } from "vitest";

import {
  commitOf,
  comparisonOf,
  feature,
  fixLogin,
  originFixLogin,
  originMain,
} from "../test/compared";
import { commitLabel, commitSections, agoOf } from "./commit-lists";
import type { CommitSection } from "./commit-lists";
import type { Comparison } from "./comparison";

const head = "aaaa1111";
const base = "bbbb2222";

// What tells each group of commits apart, of the default base and the worktree.
const commitsKey = '["commits",{"base":"default","head":"worktree"}]';
const newOnBaseKey = '["newOnBase",{"base":"default","head":"worktree"}]';

const recent: CommitSection = {
  group: "commits",
  key: commitsKey,
  title: "RECENT COMMITS",
  heading: "RECENT COMMITS",
  range: { to: head, not: null },
  pushed: null,
  first: 10,
  empty: false,
};

test("lists the commits the head has that the base hasn't, and those new on the base", () => {
  expect(commitSections(comparisonOf({ ahead: 7, behind: 3 }))).toStrictEqual([
    {
      group: "commits",
      key: commitsKey,
      title: "COMMITS",
      heading: "COMMITS (7)",
      range: { to: head, not: base },
      pushed: null,
      first: 100,
      empty: false,
    },
    {
      group: "newOnBase",
      key: newOnBaseKey,
      title: "NEW ON BASE",
      heading: "NEW ON BASE (3)",
      range: { to: base, not: head },
      pushed: null,
      first: 100,
      empty: false,
    },
  ]);
});

test("lists the head's newest commits where it has none the base hasn't", () => {
  expect(commitSections(comparisonOf({ ahead: 0, behind: 3 }))).toStrictEqual([
    recent,
    {
      group: "newOnBase",
      key: newOnBaseKey,
      title: "NEW ON BASE",
      heading: "NEW ON BASE (3)",
      range: { to: base, not: head },
      pushed: null,
      first: 100,
      empty: false,
    },
  ]);
});

const noneOnBase: CommitSection = {
  group: "newOnBase",
  key: newOnBaseKey,
  title: "NEW ON BASE",
  heading: "NEW ON BASE (0)",
  range: undefined,
  pushed: null,
  first: 100,
  empty: true,
};

test.each([
  ["there's no base", comparisonOf({ base: null, mergeBase: null, ahead: 0, behind: 0 })],
  [
    "the base has no commit",
    comparisonOf({
      base: { name: "main", ref: "refs/heads/main", commit: null },
      ahead: 4,
      behind: 0,
    }),
  ],
])("lists the head's newest commits, and none new on the base, where %s", (_, comparison) => {
  expect(commitSections(comparison)).toStrictEqual([recent, noneOnBase]);
});

test("has none new on the base where the head has all the base's commits", () => {
  expect(commitSections(comparisonOf({ ahead: 0, behind: 0 }))).toStrictEqual([
    recent,
    {
      group: "newOnBase",
      key: newOnBaseKey,
      title: "NEW ON BASE",
      heading: "NEW ON BASE (0)",
      range: { to: base, not: head },
      pushed: null,
      first: 100,
      empty: true,
    },
  ]);
});

test("lists the commits of the head picked, in the worktree's place", () => {
  const sections = commitSections(comparisonOf({ head: feature, ahead: 1, behind: 1 }));

  expect(sections.map(({ range }) => range)).toStrictEqual([
    { to: "dddd4444", not: base },
    { to: base, not: "dddd4444" },
  ]);
});

test("has the remote branch the head is pushed to for the head's commits, whichever they are, and not for the base's", () => {
  const pushed = { pushed: originFixLogin };

  expect(
    [comparisonOf(pushed), comparisonOf({ ...pushed, ahead: 0 })].map((comparison) =>
      commitSections(comparison).map((section) => [section.title, section.pushed]),
    ),
  ).toStrictEqual([
    [
      ["COMMITS", originFixLogin],
      ["NEW ON BASE", null],
    ],
    [
      ["RECENT COMMITS", originFixLogin],
      ["NEW ON BASE", null],
    ],
  ]);
});

// What tells each of the groups of commits of the comparison apart.
function keys(comparison: Comparison): string[] {
  return commitSections(comparison).map(({ key }) => key);
}

test("tells each group of commits apart by the base and the head picked, whatever the commits they're at, as HEAD moves", () => {
  const moved = comparisonOf({
    worktree: { ...fixLogin, commit: "eeee5555" },
    base: { ...originMain, commit: "ffff6666" },
    mergeBase: "9999aaaa",
  });

  const picked = comparisonOf({ picked: { base: "refs/heads/main", head: "worktree" } });

  expect(keys(moved)).toStrictEqual(keys(comparisonOf()));
  expect(keys(picked)).toStrictEqual([
    '["commits",{"base":"refs/heads/main","head":"worktree"}]',
    '["newOnBase",{"base":"refs/heads/main","head":"worktree"}]',
  ]);
});

test("lists no commits while the head has none", () => {
  const unborn = { name: "new", ref: "refs/heads/new", commit: null };

  expect(commitSections(comparisonOf({ worktree: unborn, mergeBase: null }))).toStrictEqual([]);
});

test.each([
  [0, "Just now"],
  [59, "Just now"],
  [5 * 60, "5m ago"],
  [3 * 60 * 60, "3h ago"],
  [2 * 24 * 60 * 60, "2d ago"],
])("a time %i seconds ago says %s", (seconds, text) => {
  const time = 1_700_000_000;

  expect(agoOf(time, (time + seconds) * 1000)).toBe(text);
});

test("names a commit's row by its short hash and its subject", () => {
  expect(commitLabel(commitOf({ short: "a1b2c3d", subject: "Fix the login é" }))).toBe(
    "a1b2c3d Fix the login é",
  );
});
