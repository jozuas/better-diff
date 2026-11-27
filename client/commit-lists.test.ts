import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitOf, comparedCommit, comparisonOf, feature } from "../test/compared";
import {
  commitLabel,
  commitSections,
  committedAgo,
  limited,
  listedSection,
  moreListed,
  noCommits,
} from "./commit-lists";
import type { CommitSection } from "./commit-lists";

const head = "aaaa1111";
const base = "bbbb2222";

const recent: CommitSection = {
  group: "commits",
  title: "RECENT COMMITS",
  heading: "RECENT COMMITS",
  range: { to: head, not: null },
  first: 10,
  empty: false,
};

test("lists the commits the head has that the base hasn't, and those new on the base", () => {
  expect(commitSections(comparisonOf({ ahead: 7, behind: 3 }))).toStrictEqual([
    {
      group: "commits",
      title: "COMMITS",
      heading: "COMMITS (7)",
      range: { to: head, not: base },
      first: 100,
      empty: false,
    },
    {
      group: "newOnBase",
      title: "NEW ON BASE",
      heading: "NEW ON BASE (3)",
      range: { to: base, not: head },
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
      title: "NEW ON BASE",
      heading: "NEW ON BASE (3)",
      range: { to: base, not: head },
      first: 100,
      empty: false,
    },
  ]);
});

const noneOnBase: CommitSection = {
  group: "newOnBase",
  title: "NEW ON BASE",
  heading: "NEW ON BASE (0)",
  range: undefined,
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
      title: "NEW ON BASE",
      heading: "NEW ON BASE (0)",
      range: { to: base, not: head },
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
])("a commit committed %i seconds ago says %s", (seconds, text) => {
  const committed = 1_700_000_000;

  expect(committedAgo({ committed }, (committed + seconds) * 1000)).toBe(text);
});

test("names a commit's row by its short hash and its subject", () => {
  expect(commitLabel(commitOf({ short: "a1b2c3d", subject: "Fix the login é" }))).toBe(
    "a1b2c3d Fix the login é",
  );
});

const sections = fc.constantFrom(
  ...commitSections(comparisonOf()),
  ...commitSections(comparisonOf({ base: comparedCommit("9999ffff") })),
  recent,
  noneOnBase,
);

test("a group lists as many commits as it does at first, until it's asked for more", () => {
  fc.assert(
    fc.property(sections, (section) => {
      expect(limited(section, new Map())).toMatchObject({ section, limit: section.first });
    }),
  );
});

// The limits once the group is asked for more, as many times.
function askedFor(section: CommitSection, times: number): ReadonlyMap<string, number> {
  const before = times === 0 ? new Map<string, number>() : askedFor(section, times - 1);

  return times === 0 ? before : moreListed(before, limited(section, before));
}

test("a group asked for more lists a hundred more each time", () => {
  fc.assert(
    fc.property(sections, fc.integer({ min: 1, max: 4 }), (section, times) => {
      expect(limited(section, askedFor(section, times)).limit).toBe(section.first + 100 * times);
    }),
  );
});

test("asking a group for more leaves the others listing as many as they did", () => {
  fc.assert(
    fc.property(sections, sections, fc.nat({ max: 3 }), (section, other, times) => {
      fc.pre(section !== other);

      const before = askedFor(other, times);
      const after = moreListed(before, limited(section, before));

      expect(limited(other, after).limit).toBe(other.first + 100 * times);
      expect(limited(section, after).limit).toBe(section.first + 100);
      expect(limited(section, before).limit).toBe(section.first);
    }),
  );
});

test("a group with no commits to list reads none, and no more", () => {
  expect(noCommits).toStrictEqual({ commits: [], more: false });
});

const read = { commits: [commitOf()], more: true, readAt: 1234 };

function noMore(): void {
  // Lists no more.
}

test("a group shows the commits read of it, with what lists more", () => {
  expect(
    listedSection(limited(recent, new Map()), { ...read }, ["newOnBase"], noMore),
  ).toStrictEqual({ ...read, section: recent, onMore: noMore });
});

test.each([
  ["while it's collapsed", { ...read }, ["modified", "commits"]],
  ["until its commits are read", undefined, []],
])("a group shows no commits %s", (_, commitsRead, collapsed) => {
  expect(listedSection(limited(recent, new Map()), commitsRead, collapsed, noMore)).toStrictEqual({
    commits: [],
    more: false,
    readAt: 0,
    section: recent,
    onMore: noMore,
  });
});
