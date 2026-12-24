import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  collapsedSections,
  commitGroup,
  commitHash,
  comparedChanges,
  fileGroup,
  listedCommitGroups,
} from "../test/committed-changes";
import { filePath } from "../test/file-names";
import { sidebarGroups } from "./groups";
import {
  commitOfStop,
  commitStops,
  fileOfStop,
  fileStops,
  firstRow,
  listedCommits,
  moreCommits,
  rowSelects,
  selectedStop,
  sinceReviewRow,
  uncommittedRow,
} from "./sidebar-stops";
import type { SidebarStop } from "./sidebar-stops";

test("a group of commits lists a row for each commit it shows, by its hash, and after them the row that lists more, while it has more", () => {
  expect(
    listedCommits([
      {
        section: { group: "commits" },
        commits: [{ hash: "a1b2c3d" }, { hash: "e4f5a6b" }],
        more: true,
      },
      { section: { group: "newOnBase" }, commits: [{ hash: "c7d8e9f" }], more: false },
      { section: { group: "commits" }, commits: [], more: false },
    ]),
  ).toStrictEqual([
    { group: "commits", rows: ["a1b2c3d", "e4f5a6b", "more"] },
    { group: "newOnBase", rows: ["c7d8e9f"] },
    { group: "commits", rows: [] },
  ]);
});

test("no commit's hash is what the row that lists more has in its place", () => {
  fc.assert(
    fc.property(commitHash, (hash) => {
      expect(hash).not.toBe(moreCommits);
    }),
  );
});

test("a file's row is its file's, as opened from its group, and a heading or a row of a group of commits is no file's", () => {
  fc.assert(
    fc.property(fileGroup, filePath, commitGroup, commitHash, (group, path, commits, hash) => {
      expect(fileOfStop({ group, path })).toStrictEqual({ group, path });
      expect([
        fileOfStop({ group }),
        fileOfStop({ group: commits }),
        fileOfStop({ group: commits, path: hash }),
        fileOfStop({ group: commits, path: moreCommits }),
      ]).toStrictEqual([undefined, undefined, undefined, undefined]);
    }),
  );
});

test("a commit's row is its commit's, selected in its group, and a heading, a file's row or the row that lists more is no commit's", () => {
  fc.assert(
    fc.property(fileGroup, filePath, commitGroup, commitHash, (files, path, group, hash) => {
      expect(commitOfStop({ group, path: hash })).toStrictEqual({ group, hash });
      expect([
        commitOfStop({ group }),
        commitOfStop({ group, path: moreCommits }),
        commitOfStop({ group: files }),
        commitOfStop({ group: files, path }),
        commitOfStop({ group: files, path: hash }),
      ]).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
    }),
  );
});

// What each of the sidebar's stops is: a heading, a file's row, a commit's, the row that lists
// more commits, or one of the rows of the worktree's changes.
function kindsOf({ path, ...stop }: SidebarStop): string[] {
  return [
    ...(path === undefined ? ["heading"] : []),
    ...(fileOfStop({ ...stop, path }) === undefined ? [] : ["file"]),
    ...(commitOfStop({ ...stop, path }) === undefined ? [] : ["commit"]),
    ...(path === moreCommits && fileOfStop({ ...stop, path }) === undefined ? ["more"] : []),
    ...["uncommitted", "sinceReview"].filter((row) => row === stop.group),
  ];
}

test("each of the stops of Files and of Commits is one of a heading, a file's row, a commit's row, the row that lists more commits, or one of the rows of the worktree's changes", () => {
  fc.assert(
    fc.property(
      comparedChanges,
      collapsedSections,
      listedCommitGroups,
      fc.record({ uncommitted: fc.boolean(), sinceReview: fc.boolean() }),
      (listed, collapsed, commits, rows) => {
        const stops = [
          ...fileStops(sidebarGroups(listed), collapsed),
          ...commitStops(rows, commits, collapsed),
        ];

        expect(stops.map((stop) => kindsOf(stop).length)).toStrictEqual(stops.map(() => 1));
      },
    ),
  );
});

test("the rows of the uncommitted changes and of the changes since the last review select those, a commit's row its commit, and no other stop selects anything", () => {
  fc.assert(
    fc.property(fileGroup, filePath, commitGroup, commitHash, (files, path, group, hash) => {
      expect(rowSelects(uncommittedRow)).toBe("uncommitted");
      expect(rowSelects(sinceReviewRow)).toBe("sinceReview");
      expect(rowSelects({ group, path: hash })).toStrictEqual({ group, hash });
      expect([
        rowSelects({ group }),
        rowSelects({ group, path: moreCommits }),
        rowSelects({ group: files }),
        rowSelects({ group: files, path }),
      ]).toStrictEqual([undefined, undefined, undefined, undefined]);
    }),
  );
});

test("what's selected in Commits has its stop: a commit's row, the row a range of commits reaches, or a group of commits' heading", () => {
  fc.assert(
    fc.property(commitGroup, commitHash, commitHash, (group, hash, anchor) => {
      expect(selectedStop({ group, anchor, reached: hash })).toStrictEqual({ group, path: hash });
      expect(selectedStop({ group, hash })).toStrictEqual({ group, path: hash });
      expect(rowSelects(selectedStop({ group, hash }))).toStrictEqual({ group, hash });
      expect(selectedStop("commits")).toStrictEqual({ group: "commits" });
      expect(selectedStop("newOnBase")).toStrictEqual({ group: "newOnBase" });
    }),
  );
});

test("the changes selected in Commits have their rows as their stops", () => {
  expect(selectedStop("uncommitted")).toStrictEqual(uncommittedRow);
  expect(selectedStop("sinceReview")).toStrictEqual(sinceReviewRow);
});

test("the first row is that of the first file the sidebar lists, and no commit's, wherever the sidebar has them", () => {
  expect(
    firstRow([
      { group: "commits" },
      { group: "commits", path: "a1b2c3d" },
      { group: "commits", path: moreCommits },
      { group: "committed" },
      { group: "committed", path: "a" },
      { group: "committed", path: "b" },
    ]),
  ).toStrictEqual({ group: "committed", path: "a" });
  expect(
    firstRow([
      ...fileStops(sidebarGroups({ modified: ["a"], untracked: [], staged: [] }), ["modified"]),
      ...commitStops(
        { uncommitted: true, sinceReview: true },
        [{ group: "commits", rows: ["a1b2c3d", moreCommits] }],
        [],
      ),
    ]),
  ).toBeUndefined();
});
