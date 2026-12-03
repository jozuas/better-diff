import * as fc from "fast-check";
import { afterEach, expect, test, vi } from "vitest";

import { commitOf, comparedCommit, comparisonOf } from "../test/compared";
import {
  commitSections,
  listedSection,
  morePages,
  pageQueries,
  readTogether,
} from "./commit-lists";
import type { CommitSection, PagesAsked, ReadCommits } from "./commit-lists";

afterEach(() => {
  vi.useRealTimers();
});

const recent: CommitSection = {
  group: "commits",
  title: "RECENT COMMITS",
  heading: "RECENT COMMITS",
  range: { to: "aaaa1111", not: null },
  first: 10,
  empty: false,
};

const sections = fc.constantFrom(
  ...commitSections(comparisonOf()),
  ...commitSections(comparisonOf({ base: comparedCommit("9999ffff") })),
  recent,
);

type Asked = Parameters<Parameters<typeof pageQueries>[4]>[0];

// What lists commits, and what it's been asked to list.
function listing() {
  const asked: Asked[] = [];

  return {
    asked,
    list: async (input: Asked) => {
      asked.push(input);
      await Promise.resolve();

      return { commits: [commitOf({ hash: `commit ${asked.length}` })], more: true };
    },
  };
}

// The pages the group lists its commits by, once it's been asked for so many: how many of its
// newest commits each leaves out, and how many it lists at most.
function pagesOf(section: CommitSection, asked?: PagesAsked): { skip: unknown; limit: unknown }[] {
  return pageQueries("/repository", section, asked, [], listing().list).map(({ queryKey }) => ({
    skip: queryKey.at(-2),
    limit: queryKey.at(-1),
  }));
}

// What the group has been asked for once it's asked for more, as many times.
function askedFor(section: CommitSection, times: number): PagesAsked | undefined {
  return times === 0 ? undefined : morePages(section, askedFor(section, times - 1));
}

test("a group lists its commits by one page, of as many of its newest as it lists at first, until it's asked for more", () => {
  fc.assert(
    fc.property(sections, (section) => {
      expect(pagesOf(section)).toStrictEqual([{ skip: 0, limit: section.first }]);
    }),
  );
});

test("a group asked for more lists a hundred more each time, by a page after those it lists, which stay as they are", () => {
  fc.assert(
    fc.property(sections, fc.integer({ min: 1, max: 4 }), (section, times) => {
      const pages = pagesOf(section, askedFor(section, times));

      expect(pages.slice(0, -1)).toStrictEqual(pagesOf(section, askedFor(section, times - 1)));
      expect(pages.at(-1)).toStrictEqual({
        skip: section.first + 100 * (times - 1),
        limit: 100,
      });
    }),
  );
});

test("a group asked for more twice lists its first ten, then the hundred after them, and then the hundred after those", () => {
  expect(pagesOf(recent, askedFor(recent, 2))).toStrictEqual([
    { skip: 0, limit: 10 },
    { skip: 10, limit: 100 },
    { skip: 110, limit: 100 },
  ]);
});

test("a group that lists other commits than the one asked for more, as of another base, or another group, lists them by one page, and asked for more, by two", () => {
  fc.assert(
    fc.property(sections, sections, fc.integer({ min: 1, max: 3 }), (section, other, times) => {
      fc.pre(section !== other);

      const asked = askedFor(other, times);

      expect(pagesOf(section, asked)).toHaveLength(1);
      expect(pagesOf(section, morePages(section, asked))).toHaveLength(2);
      expect(pagesOf(other, asked)).toHaveLength(times + 1);
    }),
  );
});

const newOnBase: CommitSection = {
  group: "newOnBase",
  title: "NEW ON BASE",
  heading: "NEW ON BASE (3)",
  range: { to: "bbbb2222", not: "aaaa1111" },
  first: 100,
  empty: false,
};

test("each page a group lists its commits by is a query of its own, of the directory's commits, read while the group is expanded, and never again for having been read long ago", () => {
  const { list } = listing();
  const queries = pageQueries("/repository", newOnBase, askedFor(newOnBase, 1), ["commits"], list);

  expect(queries.map(({ queryKey }) => queryKey)).toStrictEqual([
    [
      "commits",
      "/repository",
      "commits",
      "newOnBase",
      '{"to":"bbbb2222","not":"aaaa1111"}',
      0,
      100,
    ],
    [
      "commits",
      "/repository",
      "commits",
      "newOnBase",
      '{"to":"bbbb2222","not":"aaaa1111"}',
      100,
      100,
    ],
  ]);
  expect(queries.map(({ enabled, staleTime }) => [enabled, staleTime])).toStrictEqual([
    [true, Infinity],
    [true, Infinity],
  ]);
});

test("a page of a group's commits is read from the directory's repository, of the group's commits, after those the pages before it list, as of when it's read", async () => {
  vi.useFakeTimers({ now: 5000 });

  const { asked, list } = listing();
  const [, second] = pageQueries("/repository", recent, askedFor(recent, 1), [], list);

  await expect(second?.queryFn()).resolves.toStrictEqual({
    commits: [commitOf({ hash: "commit 1" })],
    more: true,
    readAt: 5000,
  });
  expect(asked).toStrictEqual([
    { directory: "/repository", to: "aaaa1111", not: null, skip: 10, limit: 100 },
  ]);
});

test("a group's pages aren't read while it's collapsed", () => {
  const { list } = listing();

  expect(
    pageQueries("/repository", recent, undefined, ["modified", "commits"], list).map(
      ({ enabled }) => enabled,
    ),
  ).toStrictEqual([false]);
});

test("a group without a base to have commits reads none, and asks for none", async () => {
  vi.useFakeTimers({ now: 5000 });

  const { asked, list } = listing();

  const [only] = pageQueries(
    "/repository",
    { ...newOnBase, range: undefined },
    undefined,
    [],
    list,
  );

  await expect(only?.queryFn()).resolves.toStrictEqual({ commits: [], more: false, readAt: 5000 });
  expect(asked).toStrictEqual([]);
});

test("no pages are read of no group", () => {
  expect(
    pageQueries("/repository", undefined, askedFor(recent, 2), [], listing().list),
  ).toStrictEqual([]);
});

test("the pages of groups of other commits, or in another directory, are told apart", () => {
  const { list } = listing();

  const keys = [
    pageQueries("/repository", recent, undefined, [], list),
    pageQueries("/other", recent, undefined, [], list),
    pageQueries("/repository", newOnBase, undefined, [], list),
    pageQueries(
      "/repository",
      { ...recent, range: { to: "cccc3333", not: null } },
      undefined,
      [],
      list,
    ),
  ].map(([page]) => JSON.stringify(page?.queryKey));

  expect(new Set(keys).size).toBe(4);
});

const first: ReadCommits = { commits: [commitOf({ hash: "1111" })], more: true, readAt: 1000 };

const second: ReadCommits = {
  commits: [commitOf({ hash: "2222" }), commitOf({ hash: "3333" })],
  more: true,
  readAt: 2000,
};

const last: ReadCommits = { commits: [commitOf({ hash: "4444" })], more: false, readAt: 3000 };

// What the pages are read as together, each as read, if it is.
function together(pages: readonly (ReadCommits | undefined)[]): ReadCommits | undefined {
  return readTogether(pages.map((data) => ({ data })));
}

test("a group's pages are read together as the commits of each in turn, with more where the last has, as of when the last was read", () => {
  expect(together([first])).toStrictEqual(first);
  expect(together([first, second])).toStrictEqual({
    commits: [...first.commits, ...second.commits],
    more: true,
    readAt: 2000,
  });
  expect(together([first, second, last])).toStrictEqual({
    commits: [...first.commits, ...second.commits, ...last.commits],
    more: false,
    readAt: 3000,
  });
});

test("a group's pages are read as those read before the first that isn't, without more while that one is being read, though one after it is read", () => {
  expect(together([first, undefined])).toStrictEqual({ ...first, more: false });
  expect(together([first, undefined, last])).toStrictEqual({ ...first, more: false });
  expect(together([first, second, undefined])).toStrictEqual({
    commits: [...first.commits, ...second.commits],
    more: false,
    readAt: 2000,
  });
});

test("a group's pages aren't read until the first is, nor are none", () => {
  expect(together([undefined])).toBeUndefined();
  expect(together([undefined, second])).toBeUndefined();
  expect(together([])).toBeUndefined();
});

const page = fc.record(
  {
    commits: fc.array(fc.constantFrom("a", "b", "c").map((hash) => commitOf({ hash }))),
    more: fc.boolean(),
    readAt: fc.nat(),
  },
  { noNullPrototype: true },
);

test("a group's pages read together have every commit of the pages read before the first that isn't, in turn", () => {
  fc.assert(
    fc.property(
      fc.array(page, { minLength: 1, maxLength: 4 }),
      fc.array(fc.option(page, { nil: undefined }), { maxLength: 2 }),
      (read, rest) => {
        expect(together([...read, undefined, ...rest])).toMatchObject({
          commits: read.flatMap(({ commits }) => commits),
        });
      },
    ),
  );
});

const read = { commits: [commitOf()], more: true, readAt: 1234 };

function noMore(): void {
  // Lists no more.
}

test("a group shows the commits read of it, with what lists more", () => {
  expect(listedSection(recent, { ...read }, ["newOnBase"], noMore)).toStrictEqual({
    ...read,
    section: recent,
    onMore: noMore,
  });
});

test.each([
  ["while it's collapsed", { ...read }, ["modified", "commits"]],
  ["until its commits are read", undefined, []],
])("a group shows no commits %s", (_, commitsRead, collapsed) => {
  expect(listedSection(recent, commitsRead, collapsed, noMore)).toStrictEqual({
    commits: [],
    more: false,
    readAt: 0,
    section: recent,
    onMore: noMore,
  });
});
