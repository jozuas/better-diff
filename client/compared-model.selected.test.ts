import { expect, test } from "vitest";

import {
  comparedWith,
  comparisonOf,
  failedRead,
  feature,
  readCompared,
  readOf,
} from "../test/compared";
import {
  listable,
  placeholderOf,
  tabShown,
  tabTargets,
  sinceReviewListed,
  uncommittedListed,
} from "./compared-model";
import type { Compared } from "./compared-model";
import type { SidebarTab } from "./tab-state";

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
  expect(tabShown(compared, "commits", false)).toBe(shown);
});

test("the sidebar shows the pull request's tab while the branch has one, and once it hasn't, Files, and the others whether it has or not", () => {
  const compared = readCompared();

  expect([tabShown(compared, "pull", true), tabShown(compared, "pull", false)]).toStrictEqual([
    "pull",
    "files",
  ]);
  expect([tabShown(compared, "commits", true), tabShown(compared, "files", true)]).toStrictEqual([
    "commits",
    "files",
  ]);
  expect(tabShown(failed, "pull", true)).toBeUndefined();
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

const tabs: SidebarTab[] = ["commits", "files", "pull"];

// What keys did to the sidebar, hidden or not, in order, with the targets they act on, of what's
// compared.
function sidebarTargets(compared: Compared | undefined, hidden: boolean, hasPull = true) {
  const done: string[] = [];

  const targets = tabTargets(compared, {
    onSidebarTab: (tab) => {
      done.push(`show ${tab}`);
    },
    hasPull,
    sidebarHidden: hidden,
    onSidebarHidden: (hiding) => {
      done.push(hiding ? "hide the sidebar" : "show the sidebar");
    },
    step: (step) => {
      done.push(`step ${step}`);

      return true;
    },
  });

  return { done, targets };
}

test.each([false, true])(
  "a key shows each of the sidebar's tabs while it has them, and the sidebar with it, hidden or not (hidden: %s)",
  (hidden) => {
    const { done, targets } = sidebarTargets(readCompared(), hidden);

    expect(tabs.map(targets.show)).toStrictEqual([true, true, true]);
    expect(done).toStrictEqual([
      "show commits",
      "show the sidebar",
      "show files",
      "show the sidebar",
      "show pull",
      "show the sidebar",
    ]);
  },
);

test("the key P does nothing while the branch has no pull request, and those of the other tabs show them", () => {
  const { done, targets } = sidebarTargets(readCompared(), true, false);

  expect(targets.show("pull")).toBe(false);
  expect(done).toStrictEqual([]);
  expect(["commits" as const, "files" as const].map(targets.show)).toStrictEqual([true, true]);
  expect(done).toStrictEqual([
    "show commits",
    "show the sidebar",
    "show files",
    "show the sidebar",
  ]);
});

test.each([
  ["while HEAD has no commit", withoutCommit],
  ["where the comparison can't be read", failed],
  ["until what's compared is read", undefined],
] as const)(
  "without the sidebar's tabs, %s, a key shows Files, as all it lists, with the sidebar, and neither Commits nor the pull request, which leave the sidebar as it is",
  (_, compared) => {
    const { done, targets } = sidebarTargets(compared, true);

    expect(tabs.map(targets.show)).toStrictEqual([false, true, false]);
    expect(done).toStrictEqual(["show the sidebar"]);
  },
);

test("keys step through the commits with the sidebar hidden, which stays so", () => {
  const { done, targets } = sidebarTargets(readCompared(), true);

  expect(targets.step(-1, () => {})).toBe(true);
  expect(done).toStrictEqual(["step -1"]);
});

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
