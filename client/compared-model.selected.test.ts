import { expect, test } from "vitest";

import {
  comparedWith,
  comparisonOf,
  failedRead,
  feature,
  mergeBase,
  readCompared,
  readOf,
  selectedCommit,
} from "../test/compared";
import type { Narrowing } from "./committed-files";
import {
  branchBetween,
  listable,
  pendingShown,
  placeholderOf,
  reviewOpens,
  selectedListedIn,
  tabShown,
  tabTargets,
  sinceReviewListed,
  uncommittedListed,
} from "./compared-model";
import type { Compared } from "./compared-model";

const nothing = { modified: [], untracked: [], staged: [] };
const onlyUntracked = { modified: [], untracked: ["u"], staged: [] };
const unborn = { name: "new", ref: "refs/heads/new", commit: null };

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

test.each<[string, Parameters<typeof comparedWith>, string]>([
  [
    "to open a file, with uncommitted changes selected",
    [onlyUntracked, [], "uncommitted"],
    "Select a file to see its changes.",
  ],
  [
    "no changes, with neither uncommitted nor committed ones",
    [nothing, [], "uncommitted"],
    "No changes",
  ],
  [
    "no uncommitted changes, with committed ones",
    [nothing, ["a"], "uncommitted"],
    "No uncommitted changes",
  ],
  [
    "to open a file, with committed changes selected and uncommitted ones",
    [onlyUntracked, ["a"], "commits"],
    "Select a file to see its changes.",
  ],
])("the view says %s, while nothing's open", (_, given, said) => {
  expect(placeholderOf(comparedWith(...given))).toBe(said);
});

test.each([
  [
    "no changes, with none uncommitted",
    { modified: [], untracked: [], staged: [], head: "aaaa1111" },
    "No changes",
  ],
  [
    "to open a file, with some uncommitted",
    { modified: ["m"], untracked: [], staged: [], head: "aaaa1111" },
    "Select a file to see its changes.",
  ],
])(
  "where the comparison can't be read, the view says %s, while nothing's open",
  (_, changes, said) => {
    expect(placeholderOf(readCompared({ changes, comparison: failedRead("git failed") }))).toBe(
      said,
    );
  },
);

test("the view says nothing until what's compared is read", () => {
  expect(placeholderOf()).toBe("");
});

test.each([
  ["while the head is the worktree, with a commit", readCompared(), "commits"],
  ["with another head", otherHead, "commits"],
  ["not while HEAD has no commit", withoutCommit, undefined],
  ["not where the comparison can't be read", failed, undefined],
  ["not until what's compared is read", undefined, undefined],
] as const)("the sidebar has its tabs %s", (_, compared, shown) => {
  expect(tabShown(compared, "commits")).toBe(shown);
});

test.each([
  ["while the head is the worktree, a partly staged file counted once", readCompared(), 4],
  ["while there are none", comparedWith(nothing, [], "uncommitted"), 0],
  ["not with another head", otherHead, undefined],
  ["not where the comparison can't be read", failed, undefined],
  ["not until what's compared is read", undefined, undefined],
] as const)(
  "the Commits tab has the uncommitted changes' row, with how many files they change, %s",
  (_, compared, count) => {
    expect(uncommittedListed(compared)).toBe(count);
  },
);

test.each([
  [
    "while the head is the worktree, and there's a review to tell by",
    readCompared({ since: 3 }),
    3,
  ],
  ["while nothing changed since", readCompared({ since: 0 }), 0],
  ["not while there's no review to tell by", readCompared(), undefined],
  [
    "not with another head",
    readCompared({ comparison: readOf(comparisonOf({ head: feature })), since: 3 }),
    undefined,
  ],
  [
    "not where the comparison can't be read",
    readCompared({ comparison: failedRead("git failed"), since: 3 }),
    undefined,
  ],
  ["not until what's compared is read", undefined, undefined],
] as const)(
  "the Commits tab has the row of the changes since the last review, with how many files they change, %s",
  (_, compared, count) => {
    expect(sinceReviewListed(compared)).toBe(count);
  },
);

test("files can list the uncommitted changes while the head is the worktree, or the comparison can't be read, and the committed files, as read, whatever's selected", () => {
  const { head: _, ...uncommitted } = readCompared().uncommitted;

  expect(listable(readCompared({ selected: "newOnBase" }))).toStrictEqual({
    ...uncommitted,
    committed: ["src/Login.ts", "both"],
  });
  expect(listable(failed)).toStrictEqual({ ...uncommitted, committed: [] });
});

test("files can list no uncommitted changes with another head", () => {
  expect(listable(otherHead)).toStrictEqual({
    ...nothing,
    committed: ["src/Login.ts", "both"],
  });
});

test("the view asks to open a file, rather than saying there are no uncommitted changes, with another head that has committed ones", () => {
  expect(placeholderOf(otherHead)).toBe("Select a file to see its changes.");
});

test("the view says there are no changes with another head that has none, though the worktree has uncommitted ones", () => {
  const compared = readCompared({
    comparison: readOf(comparisonOf({ head: feature, ahead: 0 })),
    files: { isPending: false, data: [] },
  });

  expect(placeholderOf(compared)).toBe("No changes");
});

const listed = { modified: ["m"], untracked: ["u"], staged: ["s"] };

// The uncommitted changes as listed, with what else the list says of them.
const listedWithMore = { ...listed, repositories: listed };

// What takes comments, and what takes none.
const commented = [
  ["while the head is the worktree", readCompared(), mergeBase],
  [
    "where the comparison can't be read, as Files then lists the uncommitted changes",
    failed,
    undefined,
  ],
  ["until what's compared is read", undefined, undefined],
] as const;

const uncommented = [["with another head, as Files doesn't list them", otherHead]] as const;

test.each(commented)(
  "a comment pressed in the review opens a file of the uncommitted changes, or else of the branch's committed ones, from where the comparison starts, %s",
  (_, compared, from) => {
    expect(reviewOpens(compared, listedWithMore, ["c"])).toStrictEqual({
      ...listed,
      committed: ["c"],
      from,
    });
  },
);

test.each(uncommented)("a comment pressed in the review opens no file %s", (_, compared) => {
  expect(reviewOpens(compared, listed, ["c"])).toBeUndefined();
});

test("a comment pressed in the review opens nothing until the uncommitted changes are listed", () => {
  expect(reviewOpens(readCompared(), undefined, ["c"])).toBeUndefined();
});

const pending = new Map([["a.txt", 2]]);

test.each(commented)("files' rows say how many comments are pending %s", (_, compared) => {
  expect(pendingShown(compared, pending)).toBe(pending);
});

test.each(uncommented)("files' rows say no comments are pending %s", (_, compared) => {
  expect(pendingShown(compared, pending)).toStrictEqual(new Map());
});

test("a comment pressed in the review opens one of the branch's committed files between where the comparison starts and HEAD, while the head is the worktree, whatever's selected", () => {
  const branch = { from: mergeBase, to: "aaaa1111" };

  expect(branchBetween(readCompared())).toStrictEqual(branch);
  expect(
    branchBetween(
      readCompared({ narrowing: readOf({ kind: "newOnBase" }), selected: "newOnBase" }),
    ),
  ).toStrictEqual(branch);
});

test.each([
  ["with another head, which takes no comments", otherHead],
  ["where the comparison can't be read", failed],
  ["until what's compared is read", undefined],
  [
    "where the comparison starts nowhere, as without a base",
    readCompared({
      comparison: readOf(comparisonOf({ base: null, mergeBase: null })),
    }),
  ],
  [
    "while HEAD has no commit",
    readCompared({
      comparison: readOf(comparisonOf({ worktree: unborn, mergeBase: null })),
    }),
  ],
] as const)(
  "a comment pressed in the review opens none of the branch's committed files %s",
  (_, compared) => {
    expect(branchBetween(compared)).toBeUndefined();
  },
);

// What keys did to the sidebar, hidden or not, in order, with the targets they act on, of what's
// compared.
function sidebarTargets(compared: Compared | undefined, hidden: boolean) {
  const done: string[] = [];

  const targets = tabTargets(compared, {
    onTab: (tab) => {
      done.push(`show ${tab}`);
    },
    hidden,
    onHidden: (hiding) => {
      done.push(hiding ? "hide the sidebar" : "show the sidebar");
    },
  });

  return { done, targets };
}

test.each([false, true])(
  "a key shows either of the sidebar's tabs while it has them, and the sidebar with it, hidden or not (hidden: %s)",
  (hidden) => {
    const { done, targets } = sidebarTargets(readCompared(), hidden);

    expect([targets.show("commits"), targets.show("files")]).toStrictEqual([true, true]);
    expect(done).toStrictEqual([
      "show commits",
      "show the sidebar",
      "show files",
      "show the sidebar",
    ]);
  },
);

test.each([
  ["while HEAD has no commit", withoutCommit],
  ["where the comparison can't be read", failed],
  ["until what's compared is read", undefined],
] as const)(
  "without the sidebar's tabs, %s, a key shows Files, as all it lists, with the sidebar, and not Commits, which leaves the sidebar as it is",
  (_, compared) => {
    const { done, targets } = sidebarTargets(compared, true);

    expect([targets.show("files"), targets.show("commits")]).toStrictEqual([true, false]);
    expect(done).toStrictEqual(["show the sidebar"]);
  },
);

test.each<[boolean, string]>([
  [false, "hide the sidebar"],
  [true, "show the sidebar"],
])(
  "the key S hides the sidebar while it shows, and shows it while it's hidden (hidden: %s)",
  (hidden, did) => {
    const { done, targets } = sidebarTargets(readCompared(), hidden);

    targets.toggle();

    expect(done).toStrictEqual([did]);
  },
);

const hash = "a1b2c3d4e5f6";

// What's compared with the commit selected in the group of commits, and what narrows the committed
// files as read of it.
function selectedWith(narrowing: Narrowing) {
  return readCompared({ selected: { group: "commits", hash }, narrowing: readOf(narrowing) });
}

test("the commit selected in a group of commits is one the group lists once it's read so, and in no other group", () => {
  const read = selectedWith({
    kind: "commit",
    group: "commits",
    commit: selectedCommit({ hash }),
  });

  expect(selectedListedIn(read, "commits")).toBe(hash);
  expect(selectedListedIn(read, "newOnBase")).toBeUndefined();
});

test.each([
  ["nothing is read of what's compared", undefined],
  [
    "the comparison can't be read",
    readCompared({
      comparison: failedRead("git failed"),
      selected: { group: "commits", hash },
    }),
  ],
  ["its group no longer lists it", selectedWith({ kind: "all" })],
  [
    "another commit is read in its place",
    selectedWith({
      kind: "commit",
      group: "commits",
      commit: selectedCommit({ hash: "9999ffff" }),
    }),
  ],
])("the commit selected in a group of commits isn't one it lists where %s", (_, compared) => {
  expect(selectedListedIn(compared, "commits")).toBeUndefined();
});
