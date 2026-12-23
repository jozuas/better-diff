import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  collapsedSections,
  comparedChanges,
  fileGroup,
  listedCommitGroups,
} from "../test/committed-changes";
import { filePath } from "../test/file-names";
import { sidebarGroups } from "./groups";
import type { Open, OpenFile, SectionName, SidebarGroup } from "./groups";
import {
  commitStops,
  fileStops,
  firstRow,
  indexOfStop,
  openRow,
  openStop,
  sinceReviewRow,
  stopBy,
  stopInPlace,
  uncommittedRow,
} from "./sidebar-stops";
import type { SidebarStop, StopGroup } from "./sidebar-stops";

// Files' groups as changes.list lists them, and the sections collapsed.
const files = fc.tuple(
  comparedChanges.map((listed) => sidebarGroups(listed)),
  collapsedSections,
);

// Which of the rows of the worktree's changes Commits has.
const rowsShown = fc.record({ uncommitted: fc.boolean(), sinceReview: fc.boolean() });

// The stops of the tab that shows, and its sections in order: Files, or Commits, with each of the
// rows of the worktree's changes or without, and its groups of commits.
const tab = fc.oneof(
  files.map(([groups, collapsed]) => ({
    stops: fileStops(groups, collapsed),
    order: groups.map(({ name }) => name),
  })),
  fc.tuple(rowsShown, listedCommitGroups, collapsedSections).map(([rows, commits, collapsed]) => ({
    stops: commitStops(rows, commits, collapsed),
    order: commits.map(({ group }) => group),
  })),
);

test("the stops of Files are each group's heading followed by the rows of the files it lists while it's expanded", () => {
  expect(
    fileStops(sidebarGroups({ modified: ["a", "b"], untracked: ["c"], staged: ["d"] }), [
      "untracked",
    ]),
  ).toStrictEqual([
    { group: "modified" },
    { group: "modified", path: "a" },
    { group: "modified", path: "b" },
    { group: "untracked" },
    { group: "staged" },
    { group: "staged", path: "d" },
    { group: "committed" },
  ]);
});

test("the stops of Commits are the uncommitted changes' row, and that of the changes since the last review, while it has each, and then each group of commits' heading followed by its commits' rows, and the row that lists more, while it's expanded", () => {
  const neither = { uncommitted: false, sinceReview: false };

  const commits = [
    { group: "commits" as const, rows: ["a1b2c3d", "e4f5a6b", "more"] },
    { group: "newOnBase" as const, rows: ["c7d8e9f"] },
  ];

  expect(
    commitStops({ uncommitted: true, sinceReview: true }, commits, ["newOnBase"]),
  ).toStrictEqual([
    { group: "uncommitted", path: "uncommitted" },
    { group: "sinceReview", path: "sinceReview" },
    { group: "commits" },
    { group: "commits", path: "a1b2c3d" },
    { group: "commits", path: "e4f5a6b" },
    { group: "commits", path: "more" },
    { group: "newOnBase" },
  ]);
  expect(commitStops(neither, commits, ["committed", "commits"])).toStrictEqual([
    { group: "commits" },
    { group: "newOnBase" },
    { group: "newOnBase", path: "c7d8e9f" },
  ]);
});

// The stops a step moves from each stop to in turn, from the stop given, until there's none.
function walked(
  stops: readonly SidebarStop[],
  from: SidebarStop | undefined,
  step: 1 | -1,
): SidebarStop[] {
  return from === undefined ? [] : [from, ...walked(stops, stopBy(stops, from, step), step)];
}

test("↓ from the first stop reaches each stop of the tab once, in order, and ↑ from the last each going back up", () => {
  fc.assert(
    fc.property(tab, ({ stops }) => {
      expect(walked(stops, stops[0], 1)).toStrictEqual(stops);
      expect(walked(stops, stops.at(-1), -1)).toStrictEqual(stops.toReversed());
    }),
  );
});

// Where the stop's section is in the order: before the first for the rows of the worktree's
// changes, which are above the groups of commits.
function indexIn(order: readonly SectionName[], { group }: SidebarStop): number {
  const groups: readonly StopGroup[] = order;

  return groups.indexOf(group);
}

// The heading of the section after the stop's, of the sections in order.
function headingAfter(order: readonly SectionName[], stop: SidebarStop) {
  const next = order[indexIn(order, stop) + 1];

  return next === undefined ? undefined : { group: next };
}

// The heading before the stop: its own section's for a row, and the section before's for a
// heading. None for the rows of the worktree's changes, above them all.
function headingBefore(order: readonly SectionName[], stop: SidebarStop) {
  const at = indexIn(order, stop);
  const previous = stop.path === undefined ? order[at - 1] : order[at];

  return previous === undefined ? undefined : { group: previous };
}

// A tab's stops, one of them, and its sections in order.
const someStop = tab
  .filter(({ stops }) => stops.length > 0)
  .chain(({ stops, order }) =>
    fc.tuple(fc.constant(stops), fc.constantFrom(...stops), fc.constant(order)),
  );

test("with Alt, ↓ moves from any stop to the next group's heading in its tab, and ↑ to the heading before it, its own group's from a row, and none from the rows of the worktree's changes", () => {
  fc.assert(
    fc.property(someStop, ([stops, from, order]) => {
      expect(stopBy(stops, from, 1, true)).toStrictEqual(headingAfter(order, from));
      expect(stopBy(stops, from, -1, true)).toStrictEqual(headingBefore(order, from));
    }),
  );
});

test("keys move from a stop the tab doesn't have to none", () => {
  fc.assert(
    fc.property(tab, filePath, fc.boolean(), ({ stops }, path, headings) => {
      const missing = { group: "modified" as const, path: `${path}/missing` };

      expect(stopBy(stops, missing, 1, headings)).toBeUndefined();
      expect(stopBy(stops, missing, -1, headings)).toBeUndefined();
    }),
  );
});

test("a stop's index is where the sidebar has it, and -1 where it doesn't", () => {
  const stops = fileStops(sidebarGroups({ modified: ["a"], untracked: ["a"], staged: [] }), []);

  expect(indexOfStop(stops, { group: "untracked", path: "a" })).toBe(3);
  expect(indexOfStop(stops, { group: "untracked" })).toBe(2);
  expect(indexOfStop(stops, { group: "staged", path: "a" })).toBe(-1);
});

test("the first row is that of the first file the sidebar lists, past headings and collapsed groups", () => {
  const groups = sidebarGroups({ modified: ["a"], untracked: ["b"], staged: [] });

  expect(firstRow(fileStops(groups, ["modified"]))).toStrictEqual({
    group: "untracked",
    path: "b",
  });
  expect(firstRow(fileStops(groups, ["modified", "untracked"]))).toBeUndefined();
});

test("↓ from the uncommitted changes' row moves to that of the changes since the last review, and from there to the first group of commits' heading, and ↑ back through them", () => {
  const stops = commitStops(
    { uncommitted: true, sinceReview: true },
    [{ group: "commits", rows: ["a1b2c3d"] }],
    [],
  );

  expect(stopBy(stops, uncommittedRow, 1)).toStrictEqual(sinceReviewRow);
  expect(stopBy(stops, sinceReviewRow, 1)).toStrictEqual({ group: "commits" });
  expect(stopBy(stops, { group: "commits" }, -1)).toStrictEqual(sinceReviewRow);
  expect(stopBy(stops, sinceReviewRow, -1)).toStrictEqual(uncommittedRow);
  expect(stopBy(stops, uncommittedRow, -1)).toBeUndefined();
});

test("the stop that takes the place of one gone is the one now at its index, or else the last", () => {
  const stops: SidebarStop[] = [{ group: "modified" }, { group: "modified", path: "a" }];

  expect(stopInPlace(stops, 1)).toStrictEqual({ group: "modified", path: "a" });
  expect(stopInPlace(stops, 5)).toStrictEqual({ group: "modified", path: "a" });
  expect(stopInPlace([], 0)).toBeUndefined();
});

test("what's open has the stop of the open file's row, of the row of the file the files selected reach, or of the open group's heading", () => {
  const nothing: undefined[] = [];

  expect(openStop({ group: "staged", path: "a" })).toStrictEqual({ group: "staged", path: "a" });
  expect(openStop({ group: "staged", paths: ["a", "b"] })).toStrictEqual({
    group: "staged",
    path: "b",
  });
  expect(openStop({ group: "staged" })).toStrictEqual({ group: "staged" });
  expect(openStop(nothing[0])).toBeUndefined();
});

// A file the sidebar lists in the groups, mostly, or another.
function someFile(groups: readonly SidebarGroup[]): fc.Arbitrary<OpenFile> {
  const rows = groups.flatMap(({ name, paths }) => paths.map((path) => ({ group: name, path })));
  const other = fc.record({ group: fileGroup, path: filePath });

  return rows.length === 0
    ? other
    : fc.oneof({ arbitrary: fc.constantFrom(...rows), weight: 4 }, other);
}

// What's open: nothing, a group, a file, or files selected, the last of them the file.
function someOpen(groups: readonly SidebarGroup[]): fc.Arbitrary<Open | undefined> {
  const file = someFile(groups);

  return fc.option(
    fc.oneof(
      fileGroup.map((group) => ({ group })),
      file,
      fc
        .tuple(file, fc.array(filePath, { minLength: 1, maxLength: 2 }))
        .map(([{ group, path }, before]) => ({ group, paths: [...before, path] })),
    ),
    { nil: undefined },
  );
}

// The row of the file open, or of the last of those selected, while its group is expanded and
// lists it.
function rowShown(
  groups: readonly SidebarGroup[],
  collapsed: readonly SectionName[],
  open: Open | undefined,
): SidebarStop | undefined {
  const path = open !== undefined && "paths" in open ? open.paths.at(-1) : open?.path;

  const shown = groups.some(
    ({ name, paths }) =>
      name === open?.group && !collapsed.includes(name) && paths.some((other) => other === path),
  );

  return open === undefined || path === undefined || !shown
    ? undefined
    : { group: open.group, path };
}

test("the open row is the open file's, or that of the file the files selected reach, while its group is expanded and lists it, and none while a group or nothing is open", () => {
  fc.assert(
    fc.property(
      files.chain(([groups, collapsed]) =>
        fc.tuple(fc.constant(groups), fc.constant(collapsed), someOpen(groups)),
      ),
      ([groups, collapsed, open]) => {
        expect(openRow(fileStops(groups, collapsed), open)).toStrictEqual(
          rowShown(groups, collapsed, open),
        );
      },
    ),
  );
});
