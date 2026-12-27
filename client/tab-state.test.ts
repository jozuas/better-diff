import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  commitHash,
  opened,
  sectionNames,
  selectable as selected,
} from "../test/committed-changes";
import { keptOf, shownIn, startingTab, tabState } from "./tab-state";
import type { Shown, TabState } from "./tab-state";

const sidebarTab = fc.constantFrom("files" as const, "commits" as const, "pull" as const);

// What's picked as either of the two: the worktree, the default base, a branch, by its full name,
// or a commit, by its hash.
const picked = fc.oneof(
  fc.constantFrom("worktree", "default", "refs/heads/main", "refs/remotes/origin/fix-login"),
  commitHash,
);

const sections = fc.shuffledSubarray([...sectionNames]);

// How many pages of its commits a group of commits was asked for, if it was, of the comparison the
// key names.
const asked = fc.option(
  fc.record(
    { key: fc.string({ unit: "binary" }), pages: fc.integer({ min: 1, max: 9 }) },
    { noNullPrototype: true },
  ),
  { nil: null },
);

const pages = fc.record({ commits: asked, newOnBase: asked }, { noNullPrototype: true });

const noPages = { commits: null, newOnBase: null };

// What a tab kept.
const kept: fc.Arbitrary<TabState> = fc.record(
  {
    fileListWidth: fc.integer({ min: 0, max: 4000 }),
    open: fc.option(opened, { nil: null }),
    collapsed: sections,
    expanded: sections,
    filter: fc.string({ unit: "binary" }),
    base: fc.option(picked, { nil: null }),
    head: fc.option(picked, { nil: null }),
    selected: fc.option(selected, { nil: null }),
    sidebarTab,
    pages,
    sidebarHidden: fc.boolean(),
  },
  { noNullPrototype: true },
);

// What a tab shows.
const shown: fc.Arbitrary<Shown> = fc.record(
  {
    fileListWidth: fc.integer({ min: 0, max: 4000 }),
    open: fc.option(opened, { nil: undefined }),
    collapsed: sections,
    filter: fc.string({ unit: "binary" }),
    base: picked,
    head: picked,
    selected: fc.option(selected, { nil: undefined }),
    sidebarTab,
    pages,
    sidebarHidden: fc.boolean(),
  },
  { noNullPrototype: true },
);

test("a tab reads back what it kept: the file list's width, what's open, the sections collapsed and expanded, the filter, the base and the head, what's selected in Commits, which of the sidebar's tabs shows, the pages of commits each group of commits was asked for, and whether the sidebar is hidden", () => {
  fc.assert(
    fc.property(kept, (state) => {
      expect(tabState.parse(state)).toStrictEqual(state);
    }),
  );
});

test("a tab that kept only the file list's width has nothing open, no section collapsed or expanded, no filter, no base or head picked, nothing selected in Commits yet, Files showing, no more pages of commits asked for, and the sidebar showing", () => {
  expect(tabState.parse({ fileListWidth: 380 })).toStrictEqual({
    fileListWidth: 380,
    open: null,
    collapsed: [],
    expanded: [],
    filter: "",
    base: null,
    head: null,
    selected: null,
    sidebarTab: "files",
    pages: noPages,
    sidebarHidden: false,
  });
});

test("a tab starts with the file list 280 wide, nothing open, no section collapsed or expanded, no filter, no base or head picked, nothing selected in Commits yet, Files showing, no more pages of commits asked for, and the sidebar showing", () => {
  expect(startingTab).toStrictEqual({
    fileListWidth: 280,
    open: null,
    collapsed: [],
    expanded: [],
    filter: "",
    base: null,
    head: null,
    selected: null,
    sidebarTab: "files",
    pages: noPages,
    sidebarHidden: false,
  });
});

test("a tab kept before it had tabs, with the commits' pane's height and what narrowed the committed files, is read without them, and starts again with nothing selected in Commits", () => {
  expect(
    tabState.parse({
      fileListWidth: 280,
      commitsHeight: 240,
      narrowed: { group: "commits", hash: "a1b2c3d" },
    }),
  ).toStrictEqual(startingTab);
});

test("a tab that kept a review, before the workspace kept reviews, is read without it", () => {
  const comment = { path: "a.txt", side: "old", line: 1, id: 1, body: "Why?" };

  expect(
    tabState.parse({ fileListWidth: 280, comments: [comment], message: "Fix these." }),
  ).toStrictEqual(startingTab);
});

test.each<[string, object]>([
  ["a section collapsed that isn't one", { collapsed: ["ignored"] }],
  ["a section expanded that isn't one", { expanded: ["ignored"] }],
  ["a file open in a group of commits", { open: { group: "commits", path: "a" } }],
  ["a group of commits open", { open: { group: "newOnBase" } }],
  ["a commit selected in a group of files", { selected: { group: "committed", hash: "a1b2c3d" } }],
  ["a commit selected without its hash", { selected: { group: "commits" } }],
  [
    "a range of commits selected in a group of files",
    { selected: { group: "committed", anchor: "a1b2c3d", reached: "e4f5a6b" } },
  ],
  [
    "a range of commits selected without the commit it reaches",
    { selected: { group: "commits", anchor: "a1b2c3d" } },
  ],
  [
    "a range of commits selected without the commit it was selected from",
    { selected: { group: "commits", reached: "a1b2c3d" } },
  ],
  ["a group of files selected in Commits", { selected: "staged" }],
  ["a base that isn't a name", { base: 1 }],
  ["a head that isn't a name", { head: 1 }],
  ["a base that's neither the worktree, the default base, a branch nor a commit", { base: "main" }],
  ["a head that's neither the worktree, the default base, a branch nor a commit", { head: "HEAD" }],
  ["a sidebar's tab that isn't one", { sidebarTab: "branches" }],
  ["a sidebar hidden that isn't true or false", { sidebarHidden: "yes" }],
  ["no pages of commits asked for", { pages: { commits: { key: "commits", pages: 0 } } }],
  ["pages of commits asked for without what they're of", { pages: { commits: { pages: 2 } } }],
])("a tab that kept %s isn't read", (_, state) => {
  expect(tabState.safeParse({ fileListWidth: 280, ...state }).success).toBe(false);
});

test("a tab starts showing nothing open, what's new on the base collapsed, and the threads that are resolved, or hidden, no filter, the default base and the worktree, nothing selected in Commits until it starts with something, and Files, in a sidebar that shows", () => {
  expect(shownIn(startingTab)).toStrictEqual({
    fileListWidth: 280,
    open: undefined,
    collapsed: ["newOnBase", "resolved", "hidden"],
    filter: "",
    base: "default",
    head: "worktree",
    selected: undefined,
    sidebarTab: "files",
    pages: noPages,
    sidebarHidden: false,
  });
});

// What the tab shows, with its sections collapsed in one order.
function inOrder(tab: Shown): Shown {
  return { ...tab, collapsed: tab.collapsed.toSorted() };
}

test("a tab shows again what it showed, once it's kept and read back", () => {
  fc.assert(
    fc.property(shown, (tab) => {
      expect(inOrder(shownIn(tabState.parse(keptOf(tab))))).toStrictEqual(inOrder(tab));
    }),
  );
});

test("a tab keeps what it shows of whatever it kept, and shows that again", () => {
  fc.assert(
    fc.property(kept, (state) => {
      const tab = shownIn(state);

      expect(shownIn(keptOf(tab))).toStrictEqual(tab);
      expect(keptOf(shownIn(keptOf(tab)))).toStrictEqual(keptOf(tab));
    }),
  );
});

test("what's new on the base is collapsed until it's expanded, which the tab keeps, as threads that are resolved, or hidden, are, and other sections are expanded until they're collapsed", () => {
  const starting = shownIn(startingTab);
  const expanded = keptOf({ ...starting, collapsed: ["staged", "resolved", "hidden"] });
  const collapsed = keptOf({ ...starting, collapsed: ["staged", ...starting.collapsed] });

  expect([expanded.collapsed, expanded.expanded]).toStrictEqual([["staged"], ["newOnBase"]]);
  expect([collapsed.collapsed, collapsed.expanded]).toStrictEqual([["staged"], []]);
  expect(shownIn(expanded).collapsed.toSorted()).toStrictEqual(["hidden", "resolved", "staged"]);
  expect(shownIn(collapsed).collapsed.toSorted()).toStrictEqual([
    "hidden",
    "newOnBase",
    "resolved",
    "staged",
  ]);
  expect(keptOf({ ...starting, collapsed: [] }).expanded.toSorted()).toStrictEqual([
    "hidden",
    "newOnBase",
    "resolved",
  ]);
});

test("a tab that kept what's new on the base among the sections collapsed shows it collapsed once, or expanded if it kept it so", () => {
  expect(shownIn({ ...startingTab, collapsed: ["newOnBase", "commits"] }).collapsed).toStrictEqual([
    "commits",
    "newOnBase",
    "resolved",
    "hidden",
  ]);
  expect(
    shownIn({ ...startingTab, collapsed: ["newOnBase"], expanded: ["newOnBase", "staged"] })
      .collapsed,
  ).toStrictEqual(["resolved", "hidden"]);
});

test("a tab keeps what's open, what's selected in Commits, which of the sidebar's tabs shows, the base and the head picked, the pages of commits asked for, and the sidebar hidden, and shows them again", () => {
  const tab: Shown = {
    fileListWidth: 320,
    open: { group: "committed", path: "a" },
    collapsed: ["newOnBase", "resolved", "hidden"],
    filter: "src",
    base: "refs/remotes/origin/main",
    head: "a1b2c3d",
    selected: { group: "commits", hash: "a1b2c3d" },
    sidebarTab: "commits",
    pages: { commits: { key: "commits of the worktree", pages: 2 }, newOnBase: null },
    sidebarHidden: true,
  };

  expect(keptOf(tab)).toStrictEqual({
    fileListWidth: 320,
    open: { group: "committed", path: "a" },
    collapsed: [],
    expanded: [],
    filter: "src",
    base: "refs/remotes/origin/main",
    head: "a1b2c3d",
    selected: { group: "commits", hash: "a1b2c3d" },
    sidebarTab: "commits",
    pages: { commits: { key: "commits of the worktree", pages: 2 }, newOnBase: null },
    sidebarHidden: true,
  });
  expect(keptOf({ ...tab, open: undefined, selected: undefined })).toMatchObject({
    open: null,
    selected: null,
  });
  expect(shownIn(keptOf(tab))).toStrictEqual(tab);
});
