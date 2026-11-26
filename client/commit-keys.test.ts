import { expect, test } from "vitest";

import { sidebarOf } from "../test/sidebar-keys";
import { commitKey, headingNarrows, sectionOpen, selectedIn } from "./commit-keys";
import { sidebarGroups } from "./groups";
import type { CommitGroup, Open } from "./groups";
import { moreCommits } from "./sidebar-stops";
import type { Narrowed } from "./tab-state";

// A file in COMMITTED FILES, then COMMITS's two commits and the row that lists more, and NEW ON
// BASE's one commit.
const files = sidebarGroups({ modified: [], untracked: [], staged: [], committed: ["c"] });

const commits = [
  { group: "commits", rows: ["h1", "h2", moreCommits] },
  { group: "newOnBase", rows: ["n1"] },
] as const;

const h1 = { group: "commits", path: "h1" } as const;
const h2 = { group: "commits", path: "h2" } as const;
const more = { group: "commits", path: moreCommits } as const;
const n1 = { group: "newOnBase", path: "n1" } as const;

// What's open, what narrows the committed files, whether the key is held down, and whether the
// sidebar selects commits.
interface Options {
  open?: Open | undefined;
  narrowed?: Narrowed | undefined;
  repeat?: boolean;
  selects?: boolean;
}

function sidebar({ open, narrowed, repeat = false, selects = true }: Options = {}) {
  const recorded = sidebarOf(files, open, repeat, { commits, narrowed, selects });

  return {
    ...recorded,
    // Gives a command only a commit's row hears.
    commitRowKey: (stop: { group: CommitGroup; path: string }, command: "into" | "none") =>
      commitKey(command, { stop }, recorded.sidebar),
  };
}

test("↓ and ↑ move focus to the next row or the one before, selecting the commit of a row they reach", () => {
  const { done, key } = sidebar();

  expect([key(h1, "down"), key(h2, "up")]).toStrictEqual([true, true]);
  expect(done).toStrictEqual([
    { narrow: { group: "commits", hash: "h2" } },
    { stop: h2 },
    { narrow: { group: "commits", hash: "h1" } },
    { stop: h1 },
  ]);
});

test("held down, ↓ selects the commit of the row it stops at only once keys stop passing it", () => {
  const { done, key } = sidebar({ repeat: true });

  key(h1, "down");

  expect(done).toStrictEqual([{ passCommit: { group: "commits", hash: "h2" } }, { stop: h2 }]);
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

test("↓ from a group of commits' heading selects its first commit, and from a file's row moves on to the heading", () => {
  const { done, key } = sidebar();

  key({ group: "commits" }, "down");
  key({ group: "committed", path: "c" }, "down");

  expect(done).toStrictEqual([
    { narrow: { group: "commits", hash: "h1" } },
    { stop: h1 },
    { stop: { group: "commits" } },
  ]);
});

test("with Alt, ↓ and ↑ move focus from a commit's row to the next heading or its own, selecting nothing", () => {
  const { done, key } = sidebar();

  key(h2, "groupDown");
  key(n1, "groupUp");
  key(h2, "groupUp");

  expect(done).toStrictEqual([
    { stop: { group: "newOnBase" } },
    { stop: { group: "newOnBase" } },
    { stop: { group: "commits" } },
  ]);
});

test("→ selects a commit not selected, and moves focus into its files' diffs once their view shows", () => {
  const { done, commitRowKey } = sidebar({ narrowed: { group: "commits", hash: "h1" } });

  expect(commitRowKey(n1, "into")).toBe(true);
  expect(done).toStrictEqual([
    { narrow: { group: "newOnBase", hash: "n1" } },
    { into: "committed", open: false },
  ]);
});

test.each<[string, Open | undefined]>([
  ["the files of another view are open", { group: "modified" }],
  ["one of its files is open on its own", { group: "committed", path: "c" }],
  ["nothing is open", undefined],
])("→ selects the commit selected again, to show its files, where %s", (_, open) => {
  const { done, commitRowKey } = sidebar({ open, narrowed: { group: "commits", hash: "h1" } });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([
    { narrow: { group: "commits", hash: "h1" } },
    { into: "committed", open: false },
  ]);
});

test("→ on the commit selected, while its files' view is open, moves focus into it at once", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "committed" },
    narrowed: { group: "commits", hash: "h1" },
  });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([{ into: "committed", open: true }]);
});

test("→ on the same commit selected in another group selects it there", () => {
  const { done, commitRowKey } = sidebar({
    open: { group: "committed" },
    narrowed: { group: "newOnBase", hash: "h1" },
  });

  commitRowKey(h1, "into");

  expect(done).toStrictEqual([
    { narrow: { group: "commits", hash: "h1" } },
    { into: "committed", open: false },
  ]);
});

test("the Escape key on a commit's row selects none, showing all the commits' files", () => {
  const { done, commitRowKey } = sidebar({ narrowed: { group: "commits", hash: "h1" } });

  expect(commitRowKey(h1, "none")).toBe(true);
  expect(done).toStrictEqual([{ narrow: undefined }]);
});

test("→ and Escape do nothing on the row that lists more commits, and the page hears them", () => {
  const { done, commitRowKey } = sidebar();

  expect([commitRowKey(more, "into"), commitRowKey(more, "none")]).toStrictEqual([false, false]);
  expect(done).toStrictEqual([]);
});

test("keys on a commit's row still move focus in a sidebar that selects no commits", () => {
  const { done, key, commitRowKey } = sidebar({ selects: false });

  expect([key(h1, "down"), commitRowKey(h1, "into"), commitRowKey(h1, "none")]).toStrictEqual([
    true,
    true,
    true,
  ]);
  expect(done).toStrictEqual([{ stop: h2 }, { into: "committed", open: false }]);
});

test.each<[CommitGroup, Narrowed | undefined]>([
  ["commits", undefined],
  ["newOnBase", "newOnBase"],
])("the heading of %s narrows the committed files to %j", (group, narrowed) => {
  expect(headingNarrows(group)).toBe(narrowed);
});

test.each<[CommitGroup, Narrowed | undefined, Open | undefined, boolean]>([
  ["newOnBase", "newOnBase", { group: "committed" }, true],
  ["commits", "newOnBase", { group: "committed" }, false],
  ["newOnBase", undefined, { group: "committed" }, false],
  ["newOnBase", { group: "newOnBase", hash: "n1" }, { group: "committed" }, false],
  ["newOnBase", "newOnBase", { group: "committed", path: "c" }, false],
  ["newOnBase", "newOnBase", { group: "modified" }, false],
])(
  "the heading of %s, with the committed files narrowed to %j and %j open, shows as open: %s",
  (group, narrowed, open, shown) => {
    expect(sectionOpen(group, narrowed, open)).toBe(shown);
  },
);

test.each<[Narrowed | undefined, CommitGroup, string | undefined]>([
  [{ group: "commits", hash: "h1" }, "commits", "h1"],
  [{ group: "commits", hash: "h1" }, "newOnBase", undefined],
  [{ group: "newOnBase", hash: "n1" }, "newOnBase", "n1"],
  ["newOnBase", "newOnBase", undefined],
  [undefined, "commits", undefined],
])("with the committed files narrowed to %j, %s has selected %j", (narrowed, group, hash) => {
  expect(selectedIn(narrowed, group)).toBe(hash);
});

test("a commit's row's keys are told apart from a file's", () => {
  const { sidebar: keys } = sidebar();

  expect(commitKey("into", { stop: { group: "committed", path: "c" } }, keys)).toBe(false);
});
