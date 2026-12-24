import { expect, test } from "vitest";

import { commitOf } from "../test/compared";
import {
  changedQueries,
  changedTogether,
  listedSection,
  morePages,
  pageQueries,
} from "./commit-lists";
import type { CommitSection } from "./commit-lists";

const recent: CommitSection = {
  group: "commits",
  key: "recent",
  title: "RECENT COMMITS",
  heading: "RECENT COMMITS",
  range: { to: "aaaa1111", not: null },
  pushed: null,
  first: 10,
  empty: false,
};

const newOnBase: CommitSection = {
  group: "newOnBase",
  key: "new on base",
  title: "NEW ON BASE",
  heading: "NEW ON BASE (3)",
  range: { to: "bbbb2222", not: "aaaa1111" },
  pushed: null,
  first: 100,
  empty: false,
};

type Asked = Parameters<Parameters<typeof changedQueries>[4]>[0];

// What counts the files commits change, and what it's been asked to count.
function counting() {
  const asked: Asked[] = [];

  return {
    asked,
    count: async (input: Asked) => {
      asked.push(input);
      await Promise.resolve();

      return { changed: [{ hash: `commit ${asked.length}`, files: 2 }] };
    },
  };
}

function listing() {
  return async () => {
    await Promise.resolve();

    return { commits: [], more: false };
  };
}

test("how many files a group's commits change is counted by the pages it lists them by, each a query of its own, read while the group is expanded, and once for any commits", () => {
  const asked = morePages(newOnBase);
  const queries = changedQueries("/repository", newOnBase, asked, ["commits"], counting().count);

  expect(queries.map(({ queryKey }) => queryKey)).toStrictEqual([
    ["changed", "/repository", '{"to":"bbbb2222","not":"aaaa1111"}', 0, 100],
    ["changed", "/repository", '{"to":"bbbb2222","not":"aaaa1111"}', 100, 100],
  ]);
  expect(queries.map(({ enabled, staleTime }) => [enabled, staleTime])).toStrictEqual([
    [true, Infinity],
    [true, Infinity],
  ]);
  expect(
    pageQueries("/repository", newOnBase, asked, [], listing()).map(({ queryKey }) =>
      queryKey.slice(-2),
    ),
  ).toStrictEqual(queries.map(({ queryKey }) => queryKey.slice(-2)));
});

test("how many files a page of a group's commits change is counted in the directory's repository, of the page's commits", async () => {
  const { asked, count } = counting();
  const [, second] = changedQueries("/repository", recent, morePages(recent), [], count);

  await expect(second?.queryFn()).resolves.toStrictEqual([{ hash: "commit 1", files: 2 }]);
  expect(asked).toStrictEqual([
    { directory: "/repository", to: "aaaa1111", not: null, skip: 10, limit: 100 },
  ]);
});

test("how many files a group's commits change isn't counted while it's collapsed", () => {
  expect(
    changedQueries("/repository", recent, undefined, ["modified", "commits"], counting().count).map(
      ({ enabled }) => enabled,
    ),
  ).toStrictEqual([false]);
});

test("nothing is counted of no group, nor of one without a base to have commits", () => {
  const { count } = counting();

  expect(changedQueries("/repository", undefined, undefined, [], count)).toStrictEqual([]);
  expect(
    changedQueries("/repository", { ...newOnBase, range: undefined }, undefined, [], count),
  ).toStrictEqual([]);
});

test("the counts of other commits, or in another directory, are told apart", () => {
  const { count } = counting();

  const keys = [
    changedQueries("/repository", recent, undefined, [], count),
    changedQueries("/other", recent, undefined, [], count),
    changedQueries("/repository", newOnBase, undefined, [], count),
  ].map(([page]) => JSON.stringify(page?.queryKey));

  expect(new Set(keys).size).toBe(3);
});

test("how many files a group's commits change is read together of its pages, by each commit's hash, once they're all counted", () => {
  const first = [
    { hash: "1111", files: 2 },
    { hash: "2222", files: 1 },
  ];

  const second = [{ hash: "3333", files: 40 }];

  expect(changedTogether([{ data: first }, { data: second }])).toStrictEqual(
    new Map([
      ["1111", 2],
      ["2222", 1],
      ["3333", 40],
    ]),
  );
  expect(changedTogether([{ data: first }, { data: undefined }])).toBeUndefined();
  expect(changedTogether([{ data: undefined }, { data: second }])).toBeUndefined();
  expect(changedTogether([])).toStrictEqual(new Map());
});

function noMore(): void {
  // Lists no more.
}

test("a group shows the commits read of it without how many files they change until that's counted", () => {
  const read = { commits: [commitOf()], more: true, readAt: 1234 };

  expect(listedSection(recent, { ...read }, undefined, [], noMore)).toStrictEqual({
    ...read,
    section: recent,
    changed: new Map(),
    onMore: noMore,
  });
});
