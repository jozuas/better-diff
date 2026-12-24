import { expect, test } from "vitest";

import { sidebarOf } from "../test/sidebar-keys";
import { commitKey, headingSelected, headingSelects } from "./commit-keys";
import { sidebarGroups } from "./groups";
import type { CommitGroup, Open } from "./groups";
import type { CommandIn } from "./keymap";
import { moreCommits, sinceReviewRow, uncommittedRow } from "./sidebar-stops";
import type { SidebarStop } from "./sidebar-stops";
import type { Selected } from "./tab-state";

// A file in COMMITTED FILES, which Files lists while Commits shows.
const files = sidebarGroups({ modified: [], untracked: [], staged: [], committed: ["c"] });

// Commits: the uncommitted changes' row, that of the changes since the last review, then COMMITS's
// two commits and the row that lists more, and NEW ON BASE's one commit.
const commits = [
  { group: "commits", rows: ["h1", "h2", moreCommits] },
  { group: "newOnBase", rows: ["n1"] },
] as const;

const h1 = { group: "commits", path: "h1" } as const;
const h2 = { group: "commits", path: "h2" } as const;
const more = { group: "commits", path: moreCommits } as const;
const n1 = { group: "newOnBase", path: "n1" } as const;

// COMMITS's two commits, selected from the first.
const range = { group: "commits", anchor: "h1", reached: "h2" } as const;

// What's open, what's selected in Commits, whether the key is held down, and whether Commits
// selects anything.
interface Options {
  open?: Open | undefined;
  selected?: Selected | undefined;
  repeat?: boolean;
  selects?: boolean;
}

function sidebar({ open, selected, repeat = false, selects = true }: Options = {}) {
  const recorded = sidebarOf(files, open, repeat, {
    commits,
    uncommitted: true,
    sinceReview: true,
    selected,
    selects,
  });

  return {
    ...recorded,
    // Gives a command only a row of Commits hears.
    commitRowKey: (stop: SidebarStop, command: CommandIn<"commit">) =>
      commitKey(command, { stop }, recorded.sidebar),
  };
}

test("↓ and ↑ move focus to the next row or the one before, selecting the commit of a row they reach", () => {
  const { done, key } = sidebar();

  expect([key(h1, "down"), key(h2, "up")]).toStrictEqual([true, true]);
  expect(done).toStrictEqual([
    { select: { group: "commits", hash: "h2" } },
    { stop: h2 },
    { select: { group: "commits", hash: "h1" } },
    { stop: h1 },
  ]);
});

test("held down, ↓ selects the commit of the row it stops at only once keys stop passing it", () => {
  const { done, key } = sidebar({ repeat: true });

  key(h1, "down");

  expect(done).toStrictEqual([{ passSelected: { group: "commits", hash: "h2" } }, { stop: h2 }]);
});

test("↑ from COMMITS's heading moves focus to the row of the changes since the last review, and then to the uncommitted changes', selecting them, and ↓ from there back, selecting nothing at the heading", () => {
  const { done, key } = sidebar();

  key({ group: "commits" }, "up");
  key(sinceReviewRow, "up");
  key(uncommittedRow, "down");
  key(sinceReviewRow, "down");

  expect(done).toStrictEqual([
    { select: "sinceReview" },
    { stop: sinceReviewRow },
    { select: "uncommitted" },
    { stop: uncommittedRow },
    { select: "sinceReview" },
    { stop: sinceReviewRow },
    { stop: { group: "commits" } },
  ]);
});

test("held down, ↑ selects the uncommitted changes, or those since the last review, only once keys stop passing their row", () => {
  const { done, key } = sidebar({ repeat: true });

  key({ group: "commits" }, "up");
  key(sinceReviewRow, "up");

  expect(done).toStrictEqual([
    { passSelected: "sinceReview" },
    { stop: sinceReviewRow },
    { passSelected: "uncommitted" },
    { stop: uncommittedRow },
  ]);
});

test("↓ and ↑ select nothing on the row that lists more commits, nor on a heading", () => {
  const { done, key } = sidebar();

  key(h2, "down");
  key(h1, "up");
  key(more, "down");

  expect(done).toStrictEqual([
    { stop: more },
    { stop: { group: "commits" } },
    { stop: { group: "newOnBase" } },
  ]);
});

test("↓ from a group of commits' heading selects its first commit", () => {
  const { done, key } = sidebar();

  key({ group: "commits" }, "down");

  expect(done).toStrictEqual([{ select: { group: "commits", hash: "h1" } }, { stop: h1 }]);
});

test("with Alt, ↓ and ↑ move focus from a row of Commits to the next heading or its own, selecting nothing", () => {
  const { done, key } = sidebar();

  key(h2, "groupDown");
  key(n1, "groupUp");
  key(h2, "groupUp");
  key(uncommittedRow, "groupDown");
  key(sinceReviewRow, "groupDown");

  expect(done).toStrictEqual([
    { stop: { group: "newOnBase" } },
    { stop: { group: "newOnBase" } },
    { stop: { group: "commits" } },
    { stop: { group: "commits" } },
    { stop: { group: "commits" } },
  ]);
});

test("→ selects a commit not selected, and moves focus into its files' diffs once their view shows", () => {
  const { done, commitRowKey } = sidebar({ selected: { group: "commits", hash: "h1" } });

  expect(commitRowKey(n1, "into")).toBe(true);
  expect(done).toStrictEqual([
    { select: { group: "newOnBase", hash: "n1" } },
    { into: "committed", shows: { group: "newOnBase", hash: "n1" } },
  ]);
});

test.each<[string, Open | undefined]>([
  ["the files of another view are open", { group: "modified" }],
  ["one of its files is open on its own", { group: "committed", path: "c" }],
  ["nothing is open", undefined],
])("→ selects the commit selected again, to show its files, where %s", (_, open) => {
  const { done, commitRowKey } = sidebar({ open, selected: { group: "commits", hash: "h1" } });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([
    { select: { group: "commits", hash: "h1" } },
    { into: "committed", shows: { group: "commits", hash: "h1" } },
  ]);
});

test("→ on the commit selected, while its files' view is open, moves focus into it without selecting it again", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "committed" },
    selected: { group: "commits", hash: "h1" },
  });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([{ into: "committed", shows: { group: "commits", hash: "h1" } }]);
});

test("→ on the same commit selected in another group selects it there", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "committed" },
    selected: { group: "newOnBase", hash: "h1" },
  });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([
    { select: { group: "commits", hash: "h1" } },
    { into: "committed", shows: { group: "commits", hash: "h1" } },
  ]);
});

test.each<[Selected | undefined]>([["commits"], [{ group: "commits", hash: "h1" }], [undefined]])(
  "→ on the uncommitted changes' row, with %j selected, selects them, and moves focus into what opens of them once it shows",
  (selected) => {
    const { done, commitRowKey } = sidebar({ selected });

    expect(commitRowKey(uncommittedRow, "into")).toBe(true);
    expect(done).toStrictEqual([
      { select: "uncommitted" },
      { into: undefined, shows: "uncommitted" },
    ]);
  },
);

test("→ on the uncommitted changes' row, while they're selected, moves focus into what's open of them without selecting them again", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "modified", path: "a" },
    selected: "uncommitted",
  });

  commitRowKey(uncommittedRow, "into");

  expect(done).toStrictEqual([{ into: undefined, shows: "uncommitted" }]);
});

test("→ on the row of the changes since the last review selects them, and moves focus into their files' diffs once their view shows", () => {
  const { done, commitRowKey } = sidebar({ open: { group: "committed" }, selected: "commits" });

  expect(commitRowKey(sinceReviewRow, "into")).toBe(true);
  expect(done).toStrictEqual([
    { select: "sinceReview" },
    { into: "committed", shows: "sinceReview" },
  ]);
});

test("→ on the row of the changes since the last review, while their files' view is open, moves focus into it without selecting them again", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "committed" },
    selected: "sinceReview",
  });

  commitRowKey(sinceReviewRow, "into");

  expect(done).toStrictEqual([{ into: "committed", shows: "sinceReview" }]);
});

test("the Escape key on a commit's row selects COMMITS's heading, showing all the branch's committed files", () => {
  const { done, commitRowKey } = sidebar({ selected: { group: "commits", hash: "h1" } });

  expect(commitRowKey(h1, "none")).toBe(true);
  expect(done).toStrictEqual([{ select: "commits" }]);
});

test("with Shift, ↓ and ↑ select one more commit, or one fewer, and move focus to the one the selection reaches", () => {
  const first = sidebar({ selected: { group: "commits", hash: "h1" } });
  const second = sidebar({ selected: range });

  expect(first.commitRowKey(h1, "selectDown")).toBe(true);
  expect(second.commitRowKey(h2, "selectUp")).toBe(true);
  expect(first.done).toStrictEqual([{ select: range }, { stop: h2 }]);
  expect(second.done).toStrictEqual([{ select: { group: "commits", hash: "h1" } }, { stop: h1 }]);
});

test("held down with Shift, ↓ selects the commits to the row it stops at only once keys stop passing it", () => {
  const { done, commitRowKey } = sidebar({
    repeat: true,
    selected: { group: "commits", hash: "h1" },
  });

  commitRowKey(h1, "selectDown");

  expect(done).toStrictEqual([{ passSelected: range }, { stop: h2 }]);
});

test("with Shift, ↓ and ↑ select nothing past a group's commits, nor move focus", () => {
  const { done, commitRowKey } = sidebar({ selected: range });

  expect([commitRowKey(h2, "selectDown"), commitRowKey(h1, "selectUp")]).toStrictEqual([
    true,
    true,
  ]);
  expect(done).toStrictEqual([]);
});

test("→ on the row of one of several commits selected moves focus into the diffs of all their files", () => {
  const shown = sidebar({ open: { group: "committed" }, selected: range });
  const other = sidebar({ open: { group: "committed", path: "c" }, selected: range });

  expect([shown.commitRowKey(h2, "into"), other.commitRowKey(h1, "into")]).toStrictEqual([
    true,
    true,
  ]);
  expect(shown.done).toStrictEqual([{ into: "committed", shows: range }]);
  expect(other.done).toStrictEqual([{ select: range }, { into: "committed", shows: range }]);
});

test("→ on the row of a commit that's not among those selected selects it alone", () => {
  const { done, commitRowKey } = sidebar({ open: { group: "committed" }, selected: range });

  commitRowKey(n1, "into");

  expect(done).toStrictEqual([
    { select: { group: "newOnBase", hash: "n1" } },
    { into: "committed", shows: { group: "newOnBase", hash: "n1" } },
  ]);
});

test("the Escape key on the row of one of several commits selected selects just the one, and on another's, COMMITS's heading", () => {
  const { done, commitRowKey } = sidebar({ selected: range });

  expect([commitRowKey(h2, "none"), commitRowKey(n1, "none")]).toStrictEqual([true, true]);
  expect(done).toStrictEqual([{ select: { group: "commits", hash: "h2" } }, { select: "commits" }]);
});

test.each<[string, SidebarStop]>([
  ["the row that lists more commits", more],
  ["the uncommitted changes' row", uncommittedRow],
  ["the row of the changes since the last review", sinceReviewRow],
])(
  "the Escape key, and ↓ and ↑ with Shift, do nothing on %s, and the page hears them",
  (_, stop) => {
    const { done, commitRowKey } = sidebar({ selected: "uncommitted" });

    expect([
      commitRowKey(stop, "none"),
      commitRowKey(stop, "selectDown"),
      commitRowKey(stop, "selectUp"),
    ]).toStrictEqual([false, false, false]);
    expect(done).toStrictEqual([]);
  },
);

test("→ does nothing on the row that lists more commits, and the page hears it", () => {
  const { done, commitRowKey } = sidebar();

  expect(commitRowKey(more, "into")).toBe(false);
  expect(done).toStrictEqual([]);
});

test("keys on a row of Commits still move focus where Commits selects nothing", () => {
  const { done, key, commitRowKey } = sidebar({ selects: false });

  expect([
    key(h1, "down"),
    commitRowKey(h1, "into"),
    commitRowKey(h1, "none"),
    commitRowKey(h1, "selectDown"),
    commitRowKey(uncommittedRow, "into"),
  ]).toStrictEqual([true, true, true, true, true]);
  expect(done).toStrictEqual([
    { stop: h2 },
    { into: "committed", shows: { group: "commits", hash: "h1" } },
    { stop: h2 },
    { into: undefined, shows: "uncommitted" },
  ]);
});

test.each<[CommitGroup, Selected]>([
  ["commits", "commits"],
  ["newOnBase", "newOnBase"],
])("the heading of %s selects %j", (group, selected) => {
  expect(headingSelects(group)).toBe(selected);
});

test.each<[CommitGroup, Selected | undefined, boolean]>([
  ["commits", "commits", true],
  ["newOnBase", "newOnBase", true],
  ["commits", "newOnBase", false],
  ["newOnBase", "commits", false],
  ["commits", "uncommitted", false],
  ["commits", "sinceReview", false],
  ["commits", { group: "commits", hash: "h1" }, false],
  ["newOnBase", { group: "newOnBase", hash: "n1" }, false],
  ["commits", undefined, false],
])("the heading of %s, with %j selected, is selected: %s", (group, selected, shown) => {
  expect(headingSelected(group, selected)).toBe(shown);
});

test("a commit's row's keys are told apart from a file's", () => {
  const { sidebar: keys } = sidebar();

  expect(commitKey("into", { stop: { group: "committed", path: "c" } }, keys)).toBe(false);
});
