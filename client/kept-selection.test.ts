import { expect, test } from "vitest";

import {
  comparedWith,
  comparisonOf,
  failedRead,
  feature,
  readCompared,
  readOf,
} from "../test/compared";
import type { Hidden, Open } from "./groups";
import { selecting, selectionNow, showing } from "./kept-selection";
import type { Selection } from "./kept-selection";
import type { Seen } from "./selecting";
import type { Selected } from "./tab-state";

const nothing = { modified: [], untracked: [], staged: [] };
const hidden: Hidden = { filter: "", collapsed: [] };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };
const seenAt = { head: "aaaa1111", uncommitted: true };

// What's compared of HEAD without a commit, as in a new repository.
const withoutCommit = readCompared({
  comparison: readOf(comparisonOf({ worktree: unborn, mergeBase: null })),
});

// What's compared where the comparison can't be read.
const failed = readCompared({ comparison: failedRead("git failed") });

// What's compared with another head than the worktree.
const otherHead = readCompared({
  comparison: readOf(comparisonOf({ head: feature })),
});

// What's compared of the worktree with nothing uncommitted, at the commit HEAD moved to.
const committedAll = readCompared({ changes: { ...nothing, head: "aaaa1111" } });

// The worktree as seen before HEAD moved, with something uncommitted.
const beforeCommitting: Seen = { head: "bbbb2222", uncommitted: true };

test("what's selected is what the tab keeps until what it compares is read, and nothing changes then", () => {
  const none = { keep: undefined, seen: undefined, opens: undefined };

  expect(selectionNow(undefined, undefined, undefined, hidden)).toStrictEqual({
    selected: undefined,
    ...none,
  });
  expect(selectionNow(undefined, "commits", seenAt, hidden)).toStrictEqual({
    selected: "commits",
    ...none,
  });
});

test.each<[string, Parameters<typeof selectionNow>, Selected | undefined]>([
  [
    "the uncommitted changes, while the head is the worktree",
    [readCompared(), undefined, undefined, hidden],
    "uncommitted",
  ],
  [
    "COMMITS's heading, with another head",
    [otherHead, "uncommitted", undefined, hidden],
    "commits",
  ],
  [
    "what the tab keeps, while it has something",
    [readCompared(), "newOnBase", undefined, hidden],
    "newOnBase",
  ],
  [
    "the uncommitted changes, where the comparison can't be read",
    [failed, "commits", undefined, hidden],
    "uncommitted",
  ],
])("what's selected, once what's compared is read, is %s", (_, given, selected) => {
  expect(selectionNow(...given).selected).toBe(selected);
});

test.each<[string, Parameters<typeof selectionNow>, Selected | undefined]>([
  ["what a tab starts with", [readCompared(), undefined, seenAt, hidden], "uncommitted"],
  [
    "COMMITS's heading in place of the uncommitted changes of another head",
    [otherHead, "uncommitted", undefined, hidden],
    "commits",
  ],
  [
    "the uncommitted changes, while HEAD has no commit",
    [withoutCommit, "commits", undefined, hidden],
    "uncommitted",
  ],
  [
    "nothing else, where it keeps what's selected",
    [readCompared(), "newOnBase", seenAt, hidden],
    undefined,
  ],
  [
    "nothing a tab starts with where the comparison can't be read, so it starts once it can",
    [failed, undefined, undefined, hidden],
    undefined,
  ],
  [
    "nothing else, where the comparison can't be read",
    [failed, "commits", undefined, hidden],
    undefined,
  ],
  ["nothing, until what's compared is read", [undefined, undefined, undefined, hidden], undefined],
])("the tab is to keep %s", (_, given, kept) => {
  expect(selectionNow(...given).keep).toBe(kept);
});

test("a tab whose comparison couldn't be read at first starts with COMMITS's heading once it's read, where nothing's uncommitted and the branch has commits", () => {
  const unread = selectionNow(failed, undefined, undefined, hidden);
  const read = selectionNow(committedAll, unread.keep, unread.seen, hidden);

  expect([read.selected, read.keep]).toStrictEqual(["commits", "commits"]);
});

test("the worktree is seen anew as what's compared is first read, or read of another HEAD, or with nothing uncommitted", () => {
  const compared = readCompared();

  expect(selectionNow(compared, undefined, undefined, hidden).seen).toStrictEqual(seenAt);
  expect(selectionNow(compared, undefined, beforeCommitting, hidden).seen).toStrictEqual(seenAt);
  expect(selectionNow(committedAll, "commits", seenAt, hidden).seen).toStrictEqual({
    head: "aaaa1111",
    uncommitted: false,
  });
});

test.each([
  ["as it was seen", readCompared(), seenAt],
  ["until what's compared is read", undefined, undefined],
  ["with another head", otherHead, undefined],
] as const)("the worktree isn't seen anew %s", (_, compared, before) => {
  expect(selectionNow(compared, "uncommitted", before, hidden).seen).toBeUndefined();
});

test.each<[string, Hidden, Open | undefined]>([
  [
    "the first committed file the sidebar lists",
    hidden,
    { group: "committed", path: "src/Login.ts" },
  ],
  [
    "the first committed file the filter leaves",
    { filter: "bo", collapsed: [] },
    { group: "committed", path: "both" },
  ],
  [
    "nothing, while the sidebar hides them all",
    { filter: "", collapsed: ["committed"] },
    undefined,
  ],
])(
  "once HEAD moves and leaves nothing uncommitted while the uncommitted changes are selected, where the branch has commits, COMMITS's heading is selected in their place, with %s open",
  (_, hiding, open) => {
    expect(selectionNow(committedAll, "uncommitted", beforeCommitting, hiding)).toStrictEqual({
      selected: "uncommitted",
      keep: "commits",
      seen: { head: "aaaa1111", uncommitted: false },
      opens: { open },
    });
  },
);

test.each<[string, Parameters<typeof selectionNow>]>([
  ["something else is selected", [committedAll, "newOnBase", beforeCommitting, hidden]],
  [
    "the branch has no commits",
    [
      readCompared({
        changes: { ...nothing, head: "aaaa1111" },
        comparison: readOf(comparisonOf({ ahead: 0 })),
      }),
      "uncommitted",
      beforeCommitting,
      hidden,
    ],
  ],
  ["HEAD stays", [committedAll, "uncommitted", { head: "aaaa1111", uncommitted: true }, hidden]],
  ["it's the first the worktree is seen", [committedAll, "uncommitted", undefined, hidden]],
  ["the comparison can't be read", [failed, "uncommitted", beforeCommitting, hidden]],
  ["what's compared isn't read", [undefined, "uncommitted", beforeCommitting, hidden]],
])("the uncommitted changes stay selected, with nothing else opened, where %s", (_, given) => {
  const now = selectionNow(...given);

  expect([now.keep, now.opens]).toStrictEqual([undefined, undefined]);
});

// Something committed selected, with all of it open, and what was open in the uncommitted changes.
function committedSelected(held?: Open): Selection {
  return { selected: "commits", open: { group: "committed" }, held };
}

test.each<[string, Open | undefined, Hidden, Open | undefined]>([
  [
    "what was open in them, while they list it",
    { group: "staged", path: "s" },
    hidden,
    { group: "staged", path: "s" },
  ],
  [
    "the first file they list, once what was open is gone",
    { group: "staged", path: "gone" },
    hidden,
    { group: "modified", path: "m" },
  ],
  [
    "the first file the filter leaves, where nothing was open in them",
    undefined,
    { filter: "u", collapsed: [] },
    { group: "untracked", path: "u" },
  ],
  [
    "the first file they list, never a committed one",
    { group: "committed", path: "both" },
    hidden,
    { group: "modified", path: "m" },
  ],
])(
  "selecting the uncommitted changes again opens %s, holding on to what was open",
  (_, held, hiding, open) => {
    expect(selecting(committedSelected(held), "uncommitted", readCompared(), hiding)).toStrictEqual(
      {
        selected: "uncommitted",
        open,
        held,
      },
    );
  },
);

test("selecting the uncommitted changes again opens none while there are none, never a committed file, nor until what's compared is read", () => {
  const compared = comparedWith(nothing, ["a"], "commits");
  const held = { group: "committed", path: "a" } as const;

  expect(selecting(committedSelected(held), "uncommitted", compared, hidden)?.open).toBeUndefined();
  expect(selecting(committedSelected(), "uncommitted", compared, hidden)?.open).toBeUndefined();
  expect(
    selecting(committedSelected(held), "uncommitted", undefined, hidden)?.open,
  ).toBeUndefined();
});

test("selecting the uncommitted changes while they're selected changes nothing", () => {
  const now = {
    selected: "uncommitted",
    open: { group: "modified", path: "m" },
    held: undefined,
  } as const;

  expect(selecting(now, "uncommitted", readCompared(), hidden)).toBeUndefined();
});

test.each<[string, Selection, Selected, Open | undefined]>([
  [
    "holding what was open in the uncommitted changes, while they were selected",
    {
      selected: "uncommitted",
      open: { group: "modified", path: "m" },
      held: { group: "staged", path: "s" },
    },
    "commits",
    { group: "modified", path: "m" },
  ],
  [
    "holding on to what was held, from something else committed",
    {
      selected: { group: "commits", hash: "a1b2c3d" },
      open: { group: "committed", path: "a" },
      held: { group: "staged", path: "s" },
    },
    "newOnBase",
    { group: "staged", path: "s" },
  ],
  [
    "holding nothing, before the tab started with something",
    { selected: undefined, open: { group: "modified", path: "m" }, held: undefined },
    "commits",
    undefined,
  ],
])("selecting something committed opens all of it, %s", (_, now, next, held) => {
  expect(selecting(now, next, readCompared(), hidden)).toStrictEqual({
    selected: next,
    open: { group: "committed" },
    held,
  });
});

const wasOpen: Open = { group: "modified", path: "m" };
const held: Open = { group: "staged", path: "s" };

test.each(["modified", "untracked", "staged"] as const)(
  "showing a file of the uncommitted changes, in %s, selects them, and opens it, holding what was held",
  (group) => {
    const file = { group, path: "a.txt" };

    expect(
      showing({ selected: "commits", open: { group: "committed" }, held }, file),
    ).toStrictEqual({ selected: "uncommitted", open: file, held });
    expect(
      showing({ selected: "uncommitted", open: wasOpen, held: undefined }, file),
    ).toStrictEqual({ selected: "uncommitted", open: file, held: undefined });
  },
);

test("showing a committed file selects COMMITS's heading, and opens it, holding what was open in the uncommitted changes while they were selected, and else what was held", () => {
  const file = { group: "committed", path: "a.txt" } as const;
  const commit: Selected = { group: "commits", hash: "a1b2c3d" };

  expect(showing({ selected: "uncommitted", open: wasOpen, held }, file)).toStrictEqual({
    selected: "commits",
    open: file,
    held: wasOpen,
  });
  expect(showing({ selected: commit, open: { group: "committed" }, held }, file)).toStrictEqual({
    selected: "commits",
    open: file,
    held,
  });
  expect(showing({ selected: undefined, open: wasOpen, held: undefined }, file)).toStrictEqual({
    selected: "commits",
    open: file,
    held: undefined,
  });
});

test("showing a committed file as what's selected lists it, as a thread in the commit selected, keeps that selected, and opens the file", () => {
  const file = { group: "committed", path: "a.txt" } as const;
  const shows: Selected = { group: "commits", hash: "a1b2c3d" };

  expect(
    showing({ selected: shows, open: { group: "committed" }, held }, { ...file, shows }),
  ).toStrictEqual({ selected: shows, open: file, held });
  expect(
    showing({ selected: "uncommitted", open: wasOpen, held }, { ...file, shows: "sinceReview" }),
  ).toStrictEqual({ selected: "sinceReview", open: file, held: wasOpen });
});
