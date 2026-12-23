import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  committedFile,
  committedFiles,
  comparedWith,
  comparisonOf,
  feature,
  readCompared,
  readOf,
  selectedCommit,
  uncommittedChanges,
} from "../test/compared";
import { filePath } from "../test/file-names";
import { commitSections } from "./commit-lists";
import { committedOf } from "./committed-files";
import { committedIn, groupsOf, listingIn, sectionsOf } from "./compared-model";
import { fileGroups, worktreeGroups } from "./groups";
import type { GroupName, Open, SidebarGroup } from "./groups";
import type { Selected } from "./tab-state";

const worktree = { modified: ["m", "both"], untracked: ["u"], staged: ["s", "both"] };
const changes = uncommittedChanges;
const files = committedFiles;
const commit = selectedCommit({ short: "a1b2c3d" });

test("a tab with the uncommitted changes selected lists the worktree's files, and none of the committed ones", () => {
  const comparison = comparisonOf();

  expect(readCompared({ selected: "uncommitted" })).toStrictEqual({
    comparison,
    selected: "uncommitted",
    names: worktreeGroups,
    listing: { ...worktree, committed: [] },
    uncommitted: changes,
    sections: commitSections(comparison),
    committed: committedOf(comparison, { kind: "all" }, files),
    sinceReview: undefined,
  });
});

test("a tab with all the branch's commits selected lists the committed files, and none of the worktree's, though it has them", () => {
  const comparison = comparisonOf();

  expect(readCompared({ selected: "commits" })).toStrictEqual({
    comparison,
    selected: "commits",
    names: ["committed"],
    listing: { modified: [], untracked: [], staged: [], committed: ["src/Login.ts", "both"] },
    uncommitted: changes,
    sections: commitSections(comparison),
    committed: committedOf(comparison, { kind: "all" }, files),
    sinceReview: undefined,
  });
});

test("a tab that hasn't selected anything yet starts with the uncommitted changes, where there are some", () => {
  expect(readCompared()).toMatchObject({ selected: "uncommitted", names: worktreeGroups });
});

test("a tab with another head lists only its committed files, and none of the worktree's", () => {
  const comparison = comparisonOf({ head: feature });
  const compared = readCompared({ comparison: readOf(comparison), selected: "uncommitted" });

  expect(compared).toMatchObject({
    selected: "commits",
    names: ["committed"],
    listing: { modified: [], untracked: [], staged: [], committed: ["src/Login.ts", "both"] },
  });
  expect(sectionsOf(compared)).toStrictEqual(commitSections(comparison));
});

test("a tab lists no committed files while HEAD has no commit", () => {
  const unborn = { name: "new", ref: "refs/heads/new", commit: null };
  const comparison = comparisonOf({ worktree: unborn, mergeBase: null });

  expect(readCompared({ comparison: readOf(comparison), selected: "commits" })).toMatchObject({
    selected: "uncommitted",
    names: ["modified", "untracked", "staged"],
    listing: { ...worktree, committed: [] },
    sections: [],
  });
});

test("a tab lists the files of the commit selected, called by it", () => {
  const compared = readCompared({
    selected: { group: "commits", hash: commit.hash },
    narrowing: readOf({ kind: "commit", group: "commits", commit }),
    files: readOf([committedFile("one")]),
  });

  expect(listingIn(compared)).toStrictEqual({
    modified: [],
    untracked: [],
    staged: [],
    committed: ["one"],
  });
  expect(committedIn(compared)).toMatchObject({ title: "FILES IN a1b2c3d", commit });
  expect(groupsOf(compared, "").map(({ heading }) => heading)).toStrictEqual([
    "FILES IN a1b2c3d (1)",
  ]);
});

test("a tab lists no committed files where they can't be read", () => {
  const compared = readCompared({
    files: { isPending: false, data: undefined },
    selected: "commits",
  });

  expect(listingIn(compared)).toStrictEqual({
    modified: [],
    untracked: [],
    staged: [],
    committed: [],
  });
  expect(committedIn(compared)).toMatchObject({ title: "COMMITTED FILES", files: [] });
});

test.each<[Selected, object[]]>([
  [
    "uncommitted",
    [
      { name: "modified", heading: "MODIFIED FILES (0 of 2)", paths: [] },
      { name: "untracked", heading: "UNTRACKED FILES (0 of 1)", paths: [] },
      { name: "staged", heading: "STAGED FILES (0 of 2)", paths: [] },
    ],
  ],
  [
    "commits",
    [{ name: "committed", heading: "COMMITTED FILES (1 of 2)", paths: ["src/Login.ts"] }],
  ],
])(
  "with %s selected, the sidebar's groups list the files with the filter in their paths",
  (selected, groups) => {
    expect(groupsOf(readCompared({ selected }), "LOGIN")).toMatchObject(groups);
  },
);

function headings(groups: readonly SidebarGroup[]): string[] {
  return groups.map(({ heading }) => heading);
}

const onlyUntracked = { modified: [], untracked: ["u"], staged: [] };

test("the sidebar leaves out each group without files", () => {
  const compared = comparedWith(onlyUntracked, [], "uncommitted");

  expect(headings(groupsOf(compared, ""))).toStrictEqual(["UNTRACKED FILES (1)"]);
  expect(headings(groupsOf(compared, "", { group: "untracked", path: "u" }))).toStrictEqual([
    "UNTRACKED FILES (1)",
  ]);
  expect(headings(groupsOf(comparedWith(onlyUntracked, [], "commits"), ""))).toStrictEqual([]);
});

test.each<[Open, Selected, string[]]>([
  [{ group: "modified" }, "uncommitted", ["MODIFIED FILES (0)", "UNTRACKED FILES (1)"]],
  [{ group: "staged" }, "uncommitted", ["UNTRACKED FILES (1)", "STAGED FILES (0)"]],
  [{ group: "committed" }, "commits", ["COMMITTED FILES (0)"]],
])("the sidebar lists a group without files while its view is open", (open, selected, listed) => {
  expect(headings(groupsOf(comparedWith(onlyUntracked, [], selected), "", open))).toStrictEqual(
    listed,
  );
});

const groupFiles = fc.uniqueArray(filePath, { maxLength: 3 });

test("the sidebar lists every file of every group of what's selected, and a group without files only while its view is open", () => {
  fc.assert(
    fc.property(
      fc.record({ modified: groupFiles, untracked: groupFiles, staged: groupFiles }),
      groupFiles,
      fc.constantFrom<[Selected, readonly GroupName[]]>(
        ["uncommitted", worktreeGroups],
        ["commits", ["committed"]],
      ),
      fc.option(
        fc.constantFrom(...fileGroups).map((group) => ({ group })),
        { nil: undefined },
      ),
      (uncommitted, committed, [selected, names], open) => {
        const listing = { ...uncommitted, committed };
        const groups = groupsOf(comparedWith(uncommitted, committed, selected), "", open);

        expect(
          groups.flatMap(({ name, paths }) => paths.map((path) => ({ group: name, path }))),
        ).toStrictEqual(
          names.flatMap((name) => listing[name].map((path) => ({ group: name, path }))),
        );

        for (const { name } of groups.filter(({ paths }) => paths.length === 0)) {
          expect({ group: name }).toStrictEqual(open);
        }
      },
    ),
  );
});

// What's compared while the base has no commits the head hasn't, with what's given selected.
function upToDate(selected: Selected) {
  return readCompared({ comparison: readOf(comparisonOf({ behind: 0 })), selected });
}

test("the sidebar leaves out NEW ON BASE where the base has no commits the head hasn't", () => {
  expect(sectionsOf(upToDate("commits")).map(({ heading }) => heading)).toStrictEqual([
    "COMMITS (2)",
  ]);
  expect(
    sectionsOf(upToDate({ group: "commits", hash: "a1b2c3d" })).map(({ heading }) => heading),
  ).toStrictEqual(["COMMITS (2)"]);
});

test("the sidebar lists NEW ON BASE without commits while its heading is selected", () => {
  expect(sectionsOf(upToDate("newOnBase")).map(({ heading }) => heading)).toStrictEqual([
    "COMMITS (2)",
    "NEW ON BASE (0)",
  ]);
});
