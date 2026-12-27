import { expect, test } from "vitest";

import {
  comparisonOf,
  failedRead,
  feature,
  mergeBase,
  readCompared,
  readOf,
  selectedCommit,
  selectedRange,
  sinceSent,
} from "../test/compared";
import type { Between } from "./committed-files";
import { branchBetween, pendingShown, reviewOpens } from "./review-opens";

// What's compared where the comparison can't be read.
const failed = readCompared({ comparison: failedRead("git failed") });

const unborn = { name: "new", ref: "refs/heads/new", commit: null };

// What's compared with another head than the worktree.
const otherHead = readCompared({
  comparison: readOf(comparisonOf({ head: feature })),
});

const listed = { modified: ["m"], untracked: ["u"], staged: ["s"] };
const branchFiles = { paths: ["c"], isReading: false };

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
    expect(reviewOpens(compared, listedWithMore, branchFiles)).toStrictEqual({
      ...listed,
      committed: ["c"],
      from,
      now: undefined,
      isReading: false,
    });
    expect(reviewOpens(compared, listedWithMore, { paths: [], isReading: true })?.isReading).toBe(
      true,
    );
  },
);

test.each(uncommented)("a comment pressed in the review opens no file %s", (_, compared) => {
  expect(reviewOpens(compared, listed, branchFiles)).toBeUndefined();
});

test("a comment pressed in the review opens nothing until the uncommitted changes are listed", () => {
  expect(reviewOpens(readCompared(), undefined, branchFiles)).toBeUndefined();
});

// What's selected in Commits as a comment pressed in the review, or a thread in the sidebar, opens a file.
function nowOf(given: Parameters<typeof readCompared>[0]) {
  return reviewOpens(readCompared(given), listed, branchFiles)?.now;
}

const commit = selectedCommit();
const commits = selectedRange();
const hash = { group: "commits", hash: commit.hash } as const;

const range = {
  group: "commits",
  anchor: commits.older.hash,
  reached: commits.newer.hash,
} as const;

test.each<[string, NonNullable<Parameters<typeof readCompared>[0]>, Between | undefined]>([
  ["all the branch's commits", { selected: "commits" }, undefined],
  [
    "a commit, between which and its parent its diffs go",
    { selected: hash, narrowing: readOf({ kind: "commit", group: "commits", commit }) },
    { from: "9f8e7d6c5b4a", to: commit.hash },
  ],
  [
    "a range of commits, between whose ends its diffs go",
    { selected: range, narrowing: readOf({ kind: "range", selected: range, commits }) },
    { from: "0000ffff0000", to: commits.newer.hash },
  ],
  [
    "the changes since the last review",
    { selected: "sinceReview", narrowing: readOf({ kind: "sinceReview", ...sinceSent }) },
    undefined,
  ],
])(
  "a thread can show in what's selected in Commits, by the files it lists: %s",
  (_, given, between) => {
    expect(nowOf(given)).toStrictEqual({
      selected: given.selected,
      files: ["src/Login.ts", "both"],
      between,
    });
  },
);

test("a thread shows in neither the uncommitted changes as what's selected, which their groups list, nor what's new on the base", () => {
  expect(nowOf({ selected: "uncommitted" })).toBeUndefined();
  expect(
    nowOf({ selected: "newOnBase", narrowing: readOf({ kind: "newOnBase" }) }),
  ).toBeUndefined();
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
