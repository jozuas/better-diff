import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedFile, comparisonOf, feature, selectedCommit } from "../test/compared";
import { filePath } from "../test/file-names";
import { commitSections } from "./commit-lists";
import { committedOf } from "./committed-files";
import {
  barShown,
  committedIn,
  comparedOf,
  comparisonIn,
  groupsOf,
  listingIn,
  sectionsOf,
} from "./compared-model";
import type { Reads } from "./compared-model";
import { fileGroups } from "./groups";
import type { Open, SidebarGroup } from "./groups";

const changes = { modified: ["m", "both"], untracked: ["u"], staged: ["s", "both"] };
const files = [committedFile("src/Login.ts"), committedFile("both")];
const commit = selectedCommit({ short: "a1b2c3d" });

// What's read of a comparison of the worktree with its base, all of it, but for what's given.
function readsOf(given: Partial<Reads> = {}): Reads {
  return {
    changes,
    comparison: { isPending: false, data: comparisonOf() },
    narrowing: { kind: "all" },
    files: { isPending: false, data: files },
    ...given,
  };
}

test("a tab compares the worktree's files and the committed ones, once all is read", () => {
  const comparison = comparisonOf();

  expect(comparedOf(readsOf({ comparison: { isPending: false, data: comparison } }))).toStrictEqual(
    {
      comparison,
      names: ["modified", "untracked", "staged", "committed"],
      listing: { ...changes, committed: ["src/Login.ts", "both"] },
      sections: commitSections(comparison),
      committed: committedOf(comparison, { kind: "all" }, files),
    },
  );
});

test("a tab with another head lists only its committed files, and none of the worktree's", () => {
  const comparison = comparisonOf({ head: feature });
  const compared = comparedOf(readsOf({ comparison: { isPending: false, data: comparison } }));

  expect(compared).toMatchObject({
    names: ["committed"],
    listing: { modified: [], untracked: [], staged: [], committed: ["src/Login.ts", "both"] },
  });
  expect(sectionsOf(compared)).toStrictEqual(commitSections(comparison));
});

test("a tab lists no committed files while HEAD has no commit", () => {
  const unborn = { name: "new", ref: "refs/heads/new", commit: null };
  const comparison = comparisonOf({ worktree: unborn, mergeBase: null });

  expect(comparedOf(readsOf({ comparison: { isPending: false, data: comparison } }))).toMatchObject(
    {
      names: ["modified", "untracked", "staged"],
      listing: { ...changes, committed: [] },
      sections: [],
    },
  );
});

test("a tab lists the files of the commit selected, called by it", () => {
  const compared = comparedOf(
    readsOf({
      narrowing: { kind: "commit", group: "commits", commit },
      files: { isPending: false, data: [committedFile("one")] },
    }),
  );

  expect(listingIn(compared)).toStrictEqual({ ...changes, committed: ["one"] });
  expect(committedIn(compared)).toMatchObject({ title: "FILES IN a1b2c3d", commit });
  expect(groupsOf(compared, "").map(({ heading }) => heading)).toStrictEqual([
    "MODIFIED FILES (2)",
    "UNTRACKED FILES (1)",
    "STAGED FILES (2)",
    "FILES IN a1b2c3d (1)",
  ]);
});

test("a tab lists no committed files where they can't be read", () => {
  const compared = comparedOf(readsOf({ files: { isPending: false, data: undefined } }));

  expect(listingIn(compared)).toStrictEqual({ ...changes, committed: [] });
  expect(committedIn(compared)).toMatchObject({ title: "COMMITTED FILES", files: [] });
});

test.each([
  ["the worktree's changes", { changes: undefined }],
  ["the comparison", { comparison: { isPending: true, data: undefined } }],
  ["the comparison, read before", { comparison: { isPending: true, data: comparisonOf() } }],
  ["what narrows the committed files", { narrowing: undefined }],
  ["the committed files", { files: { isPending: true, data: undefined } }],
  ["the committed files, read before", { files: { isPending: true, data: files } }],
])("a tab compares nothing until it has read %s", (_, given) => {
  const compared = comparedOf(readsOf(given));

  expect(compared).toBeUndefined();
  expect(groupsOf(compared, "")).toStrictEqual([]);
  expect(sectionsOf(compared)).toStrictEqual([]);
  expect([listingIn(compared), comparisonIn(compared), committedIn(compared)]).toStrictEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

const failed = { isPending: false, data: undefined };

test.each([
  ["with the rest read", {}],
  ["with nothing else read", { narrowing: undefined, files: { isPending: true, data: undefined } }],
])("a tab whose comparison can't be read still lists the worktree's changes, %s", (_, given) => {
  const compared = comparedOf(readsOf({ ...given, comparison: failed }));

  expect(compared).toStrictEqual({
    comparison: undefined,
    names: ["modified", "untracked", "staged"],
    listing: { ...changes, committed: [] },
    sections: [],
    committed: undefined,
  });
  expect(groupsOf(compared, "").map(({ heading }) => heading)).toStrictEqual([
    "MODIFIED FILES (2)",
    "UNTRACKED FILES (1)",
    "STAGED FILES (2)",
  ]);
});

test("the sidebar's groups list the files with the filter in their paths", () => {
  const compared = comparedOf(readsOf());

  expect(groupsOf(compared, "LOGIN")).toMatchObject([
    { name: "modified", heading: "MODIFIED FILES (0 of 2)", paths: [] },
    { name: "untracked", heading: "UNTRACKED FILES (0 of 1)", paths: [] },
    { name: "staged", heading: "STAGED FILES (0 of 2)", paths: [] },
    { name: "committed", heading: "COMMITTED FILES (1 of 2)", paths: ["src/Login.ts"] },
  ]);
});

function headings(groups: readonly SidebarGroup[]): string[] {
  return groups.map(({ heading }) => heading);
}

// What a comparison with these uncommitted and committed files has, of all the branch's commits.
function comparedWith(uncommitted: Reads["changes"], committed: readonly string[]) {
  return comparedOf(
    readsOf({
      changes: uncommitted,
      files: { isPending: false, data: committed.map(committedFile) },
    }),
  );
}

const onlyUntracked = comparedWith({ modified: [], untracked: ["u"], staged: [] }, []);

test("the sidebar leaves out each group without files", () => {
  expect(headings(groupsOf(onlyUntracked, ""))).toStrictEqual(["UNTRACKED FILES (1)"]);
  expect(headings(groupsOf(onlyUntracked, "", { group: "untracked", path: "u" }))).toStrictEqual([
    "UNTRACKED FILES (1)",
  ]);
});

test.each<[Open, string]>([
  [{ group: "modified" }, "MODIFIED FILES (0)"],
  [{ group: "staged" }, "STAGED FILES (0)"],
  [{ group: "committed" }, "COMMITTED FILES (0)"],
])("the sidebar lists a group without files while its view is open", (open, heading) => {
  expect(headings(groupsOf(onlyUntracked, "", open))).toContain(heading);
  expect(groupsOf(onlyUntracked, "", open)).toHaveLength(2);
});

const groupFiles = fc.uniqueArray(filePath, { maxLength: 3 });

test("the sidebar lists every file of every group, and a group without files only while its view is open", () => {
  fc.assert(
    fc.property(
      fc.record({ modified: groupFiles, untracked: groupFiles, staged: groupFiles }),
      groupFiles,
      fc.option(
        fc.constantFrom(...fileGroups).map((group) => ({ group })),
        { nil: undefined },
      ),
      (uncommitted, committed, open) => {
        const listing = { ...uncommitted, committed };
        const groups = groupsOf(comparedWith(uncommitted, committed), "", open);

        expect(
          groups.flatMap(({ name, paths }) => paths.map((path) => ({ group: name, path }))),
        ).toStrictEqual(
          fileGroups.flatMap((name) => listing[name].map((path) => ({ group: name, path }))),
        );

        for (const { name } of groups.filter(({ paths }) => paths.length === 0)) {
          expect({ group: name }).toStrictEqual(open);
        }
      },
    ),
  );
});

const upToDate = comparedOf(
  readsOf({ comparison: { isPending: false, data: comparisonOf({ behind: 0 }) } }),
);

test("the sidebar leaves out NEW ON BASE where the base has no commits the head hasn't", () => {
  expect(sectionsOf(upToDate).map(({ heading }) => heading)).toStrictEqual(["COMMITS (2)"]);
  expect(
    sectionsOf(upToDate, "newOnBase", { group: "committed", path: "a" }).map(
      ({ heading }) => heading,
    ),
  ).toStrictEqual(["COMMITS (2)"]);
});

test("the sidebar lists NEW ON BASE without commits while its view is open", () => {
  expect(
    sectionsOf(upToDate, "newOnBase", { group: "committed" }).map(({ heading }) => heading),
  ).toStrictEqual(["COMMITS (2)", "NEW ON BASE (0)"]);
});

test("the sidebar has the comparison's bar once it's read", () => {
  const compared = comparedOf(readsOf());

  expect(comparisonIn(compared)).toStrictEqual(comparisonOf());
  expect(barShown(compared, null)).toStrictEqual({ kind: "bar", comparison: comparisonOf() });
  expect(barShown(compared, new Error("stale"))).toStrictEqual({
    kind: "bar",
    comparison: comparisonOf(),
  });
});

test("the sidebar says why the comparison can't be read, in its bar's place", () => {
  const compared = comparedOf(readsOf({ comparison: failed }));
  const why = { kind: "failed", message: "git failed" };

  expect(barShown(compared, new Error("git failed"))).toStrictEqual(why);
  expect(barShown(undefined, new Error("git failed"))).toStrictEqual(why);
});

test("the sidebar has nothing above its filter until the comparison is read", () => {
  expect(barShown(undefined, null)).toStrictEqual({ kind: "none" });
  expect(barShown(comparedOf(readsOf({ comparison: failed })), null)).toStrictEqual({
    kind: "none",
  });
});
