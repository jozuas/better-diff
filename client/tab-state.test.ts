import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitGroup, commitHash, opened, sectionNames } from "../test/committed-changes";
import { keptOf, shownIn, startingTab, tabState } from "./tab-state";
import type { Narrowed, Shown, TabState } from "./tab-state";

// What narrows the committed files: a commit selected in a group of commits, or all that's new on
// the base.
const narrowed: fc.Arbitrary<Narrowed> = fc.oneof(
  fc.record({ group: commitGroup, hash: commitHash }, { noNullPrototype: true }),
  fc.constant("newOnBase" as const),
);

// A branch picked, by its full name, or a commit, by its hash, or none.
const picked = fc.option(
  fc.oneof(fc.constantFrom("refs/heads/main", "refs/remotes/origin/fix-login"), commitHash),
  { nil: null },
);

const sections = fc.shuffledSubarray([...sectionNames]);

// A height wanted of the commits' pane, or none.
const commitsHeight = fc.option(fc.integer({ min: 0, max: 4000 }), { nil: null });

// What a tab kept.
const kept: fc.Arbitrary<TabState> = fc.record(
  {
    fileListWidth: fc.integer({ min: 0, max: 4000 }),
    commitsHeight,
    open: fc.option(opened, { nil: null }),
    collapsed: sections,
    expanded: sections,
    filter: fc.string({ unit: "binary" }),
    base: picked,
    head: picked,
    narrowed: fc.option(narrowed, { nil: null }),
  },
  { noNullPrototype: true },
);

// What a tab shows.
const shown: fc.Arbitrary<Shown> = fc.record(
  {
    fileListWidth: fc.integer({ min: 0, max: 4000 }),
    commitsHeight,
    open: fc.option(opened, { nil: undefined }),
    collapsed: sections,
    filter: fc.string({ unit: "binary" }),
    base: picked,
    head: picked,
    narrowed: fc.option(narrowed, { nil: undefined }),
  },
  { noNullPrototype: true },
);

test("a tab reads back what it kept: the file list's width, the commits' pane's height, what's open, the sections collapsed and expanded, the filter, the base and the head, and what narrows the committed files", () => {
  fc.assert(
    fc.property(kept, (state) => {
      expect(tabState.parse(state)).toStrictEqual(state);
    }),
  );
});

test("a tab that kept only the file list's width has no height wanted of the commits' pane, nothing open, no section collapsed or expanded, no filter, no base or head picked, and nothing narrowing the committed files", () => {
  expect(tabState.parse({ fileListWidth: 380 })).toStrictEqual({
    fileListWidth: 380,
    commitsHeight: null,
    open: null,
    collapsed: [],
    expanded: [],
    filter: "",
    base: null,
    head: null,
    narrowed: null,
  });
});

test("a tab starts with the file list 280 wide, no height wanted of the commits' pane, nothing open, no section collapsed or expanded, no filter, no base or head picked, and nothing narrowing the committed files", () => {
  expect(startingTab).toStrictEqual({
    fileListWidth: 280,
    commitsHeight: null,
    open: null,
    collapsed: [],
    expanded: [],
    filter: "",
    base: null,
    head: null,
    narrowed: null,
  });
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
  ["a commit selected in a group of files", { narrowed: { group: "committed", hash: "a1b2c3d" } }],
  ["a commit selected without its hash", { narrowed: { group: "commits" } }],
  ["the committed files narrowed to all the head's commits", { narrowed: "commits" }],
  ["a base that isn't a name", { base: 1 }],
  ["a head that isn't a name", { head: 1 }],
  ["a height of the commits' pane that isn't a number", { commitsHeight: "300" }],
])("a tab that kept %s isn't read", (_, state) => {
  expect(tabState.safeParse({ fileListWidth: 280, ...state }).success).toBe(false);
});

test("a tab starts showing no height wanted of the commits' pane, nothing open, what's new on the base collapsed, no filter, the default base and the worktree, and all the branch's commits", () => {
  expect(shownIn(startingTab)).toStrictEqual({
    fileListWidth: 280,
    commitsHeight: null,
    open: undefined,
    collapsed: ["newOnBase"],
    filter: "",
    base: null,
    head: null,
    narrowed: undefined,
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

test("what's new on the base is collapsed until it's expanded, which the tab keeps, and other sections are expanded until they're collapsed", () => {
  const expanded = keptOf({ ...shownIn(startingTab), collapsed: ["staged"] });
  const collapsed = keptOf({ ...shownIn(startingTab), collapsed: ["staged", "newOnBase"] });

  expect([expanded.collapsed, expanded.expanded]).toStrictEqual([["staged"], ["newOnBase"]]);
  expect([collapsed.collapsed, collapsed.expanded]).toStrictEqual([["staged"], []]);
  expect(shownIn(expanded).collapsed).toStrictEqual(["staged"]);
  expect(shownIn(collapsed).collapsed.toSorted()).toStrictEqual(["newOnBase", "staged"]);
});

test("a tab that kept what's new on the base among the sections collapsed shows it collapsed once, or expanded if it kept it so", () => {
  expect(shownIn({ ...startingTab, collapsed: ["newOnBase", "commits"] }).collapsed).toStrictEqual([
    "commits",
    "newOnBase",
  ]);
  expect(
    shownIn({ ...startingTab, collapsed: ["newOnBase"], expanded: ["newOnBase", "staged"] })
      .collapsed,
  ).toStrictEqual([]);
});

test("a tab keeps the commits' pane's height, what's open, what narrows the committed files, and the base and the head picked, and shows them again", () => {
  const tab: Shown = {
    fileListWidth: 320,
    commitsHeight: 240,
    open: { group: "committed", path: "a" },
    collapsed: ["newOnBase"],
    filter: "src",
    base: "refs/remotes/origin/main",
    head: "a1b2c3d",
    narrowed: { group: "commits", hash: "a1b2c3d" },
  };

  expect(keptOf(tab)).toStrictEqual({
    fileListWidth: 320,
    commitsHeight: 240,
    open: { group: "committed", path: "a" },
    collapsed: [],
    expanded: [],
    filter: "src",
    base: "refs/remotes/origin/main",
    head: "a1b2c3d",
    narrowed: { group: "commits", hash: "a1b2c3d" },
  });
  expect(keptOf({ ...tab, open: undefined, narrowed: undefined })).toMatchObject({
    open: null,
    narrowed: null,
  });
  expect(shownIn(keptOf(tab))).toStrictEqual(tab);
});
