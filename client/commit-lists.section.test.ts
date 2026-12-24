import { expect, test } from "vitest";

import { commitOf } from "../test/compared";
import { listedSection } from "./commit-lists";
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

const read = { commits: [commitOf()], more: true, readAt: 1234 };

function noMore(): void {
  // Lists no more.
}

const changed = new Map([[commitOf().hash, 3]]);

test("a group shows the commits read of it, with how many files they change, and what lists more", () => {
  expect(listedSection(recent, { ...read }, changed, ["newOnBase"], noMore)).toStrictEqual({
    ...read,
    section: recent,
    changed,
    onMore: noMore,
  });
});

test.each([
  ["while it's collapsed", { ...read }, ["modified", "commits"]],
  ["until its commits are read", undefined, []],
])("a group shows no commits %s", (_, commitsRead, collapsed) => {
  expect(listedSection(recent, commitsRead, changed, collapsed, noMore)).toStrictEqual({
    commits: [],
    more: false,
    readAt: 0,
    section: recent,
    changed,
    onMore: noMore,
  });
});
