import * as fc from "fast-check";
import { expect, test } from "vitest";

import { groupName, nothingHidden } from "../test/changes";
import { comparedChanges, fileGroup, hiddenSections } from "../test/committed-changes";
import { filePath } from "../test/file-names";
import {
  fileAfter,
  fileGroups,
  openAfter,
  placeholder,
  statusOf,
  sidebarGroups,
  uncommittedSide,
  underFilter,
  worktreeGroups,
} from "./groups";
import type { Changes, GroupName, Hidden, OpenFile } from "./groups";

type Compared = Required<Changes>;

// The changes of a clean worktree whose branch's commits change the files at the paths.
function committed(...paths: string[]): Compared {
  return { modified: [], untracked: [], staged: [], committed: paths };
}

test("the worktree's groups are the modified, untracked and staged files, and the committed files come after them", () => {
  expect(worktreeGroups).toStrictEqual(["modified", "untracked", "staged"]);
  expect(fileGroups).toStrictEqual(["modified", "untracked", "staged", "committed"]);
});

test.each<[GroupName, string | undefined]>([
  ["modified", "unstaged"],
  ["untracked", "unstaged"],
  ["staged", "staged"],
  ["committed", undefined],
])(
  "of the worktree's uncommitted changes, a file opened from %s files shows the diff %s",
  (group, side) => {
    expect(uncommittedSide(group)).toBe(side);
  },
);

test("heads the committed files with what narrows them, and the other groups with their own titles, listing only the groups named, in their order", () => {
  const listed = { modified: ["src/a"], untracked: ["b"], staged: [], committed: ["src/c", "d"] };

  expect(sidebarGroups(listed, "", ["committed", "modified"], "FILES IN a1b2c3d")).toStrictEqual([
    {
      name: "committed",
      title: "FILES IN a1b2c3d",
      heading: "FILES IN a1b2c3d (2)",
      paths: ["src/c", "d"],
      files: ["src/c", "d"],
    },
    {
      name: "modified",
      title: "MODIFIED FILES",
      heading: "MODIFIED FILES (1)",
      paths: ["src/a"],
      files: ["src/a"],
    },
  ]);
  expect(sidebarGroups(listed, "SRC", ["committed"], "FILES NEW ON BASE")).toStrictEqual([
    {
      name: "committed",
      title: "FILES NEW ON BASE",
      heading: "FILES NEW ON BASE (1 of 2)",
      paths: ["src/c"],
      files: undefined,
    },
  ]);
});

test("each group named is listed as it is among all the groups, whatever the filter and the committed files' title", () => {
  fc.assert(
    fc.property(
      comparedChanges,
      hiddenSections,
      fc.shuffledSubarray([...fileGroups]),
      fc.string({ unit: "binary" }),
      (listed, { filter }, names, title) => {
        const all = sidebarGroups(listed, filter, fileGroups, title);

        expect(sidebarGroups(listed, filter, names, title)).toStrictEqual(
          names.map((name) => all.find((group) => group.name === name)),
        );
      },
    ),
  );
});

test('says "No uncommitted changes" in place of a diff while only the committed files list any', () => {
  expect(placeholder(committed("a"))).toBe("No uncommitted changes");
});

test("asks to open a file while only the committed files list any, of what has no uncommitted changes, as a head other than the worktree", () => {
  expect(placeholder(committed("a"), false)).toBe("Select a file to see its changes.");
  expect(placeholder(committed(), false)).toBe("No changes");
});

test.each(worktreeGroups)(
  "asks to open a file while %s files has one, with files committed too or without",
  (name) => {
    expect(placeholder({ ...committed("a"), [name]: ["b"] })).toBe(
      "Select a file to see its changes.",
    );
    expect(placeholder({ ...committed(), [name]: ["b"] })).toBe(
      "Select a file to see its changes.",
    );
  },
);

test("once the changes are first listed, opens the first committed file the sidebar lists, where nothing's uncommitted", () => {
  const listed = committed("b.md", "a.txt");

  expect(openAfter(undefined, undefined, listed, nothingHidden)).toStrictEqual({
    group: "committed",
    path: "b.md",
  });
  expect(openAfter(undefined, undefined, listed, { filter: "TXT", collapsed: [] })).toStrictEqual({
    group: "committed",
    path: "a.txt",
  });
  expect(
    openAfter(undefined, undefined, listed, { filter: "", collapsed: ["committed"] }),
  ).toBeUndefined();
  expect(
    openAfter(undefined, undefined, { ...listed, staged: ["c"] }, nothingHidden),
  ).toStrictEqual({ group: "staged", path: "c" });
});

test("once the changes are first listed, a committed file the tab showed stays open while the committed files still list it, and else the first file the sidebar lists opens", () => {
  const shown: OpenFile = { group: "committed", path: "a" };

  expect(openAfter(shown, undefined, committed("b", "a"), nothingHidden)).toBe(shown);
  expect(openAfter(shown, undefined, committed("b"), nothingHidden)).toStrictEqual({
    group: "committed",
    path: "b",
  });
  expect(
    openAfter(shown, undefined, { modified: [], untracked: ["c"], staged: [] }, nothingHidden),
  ).toStrictEqual({ group: "untracked", path: "c" });
});

test("once the open file leaves the worktree's groups, the view moves on to another file in them, and never on to a committed file", () => {
  const before = { ...committed("c"), modified: ["a"] };

  expect(
    openAfter({ group: "modified", path: "a" }, before, committed("c", "a"), nothingHidden),
  ).toBeUndefined();
  expect(
    openAfter(
      { group: "modified", path: "a" },
      before,
      { ...committed("c", "a"), staged: ["d"] },
      nothingHidden,
    ),
  ).toStrictEqual({ group: "staged", path: "d" });
  expect(
    openAfter(
      { group: "staged", path: "a" },
      { ...committed("c"), staged: ["a"] },
      { ...committed("c", "a"), untracked: ["d"] },
      nothingHidden,
    ),
  ).toStrictEqual({ group: "untracked", path: "d" });
});

// The changes once the open file at the path leaves the group, with the group listing only the
// files the filter hides of it.
function noneShownIn(listed: Compared, group: GroupName, path: string, filter: string): Compared {
  const shown = sidebarGroups(listed, filter).find(({ name }) => name === group)?.paths ?? [];

  return {
    ...listed,
    [group]: listed[group].filter((other) => other !== path && !shown.includes(other)),
  };
}

test("once the open file's group, one of the worktree's, shows no file, the view moves on as it would with no file committed", () => {
  fc.assert(
    fc.property(
      groupName,
      filePath,
      comparedChanges,
      hiddenSections,
      (group, path, listed, sidebar) => {
        const now = noneShownIn(listed, group, path, sidebar.filter);
        const then = { ...listed, [group]: [path] };

        expect(openAfter({ group, path }, then, now, sidebar)).toStrictEqual(
          openAfter({ group, path }, then, { ...now, committed: [] }, sidebar),
        );
      },
    ),
    { examples: [["modified", "a", committed("c"), nothingHidden]] },
  );
});

test("once the open file leaves the committed files, the view moves on to the next one in them, or else the closest one before it", () => {
  const open: OpenFile = { group: "committed", path: "b" };
  const before = { ...committed("a", "b", "c"), modified: ["m"] };

  expect(
    openAfter(open, before, { ...committed("a", "c"), modified: ["m"] }, nothingHidden),
  ).toStrictEqual({ group: "committed", path: "c" });
  expect(
    openAfter(open, before, { ...committed("a"), modified: ["m"] }, nothingHidden),
  ).toStrictEqual({ group: "committed", path: "a" });
  expect(
    openAfter(
      open,
      before,
      { ...committed("a", "c"), modified: ["m"] },
      {
        filter: "",
        collapsed: ["committed"],
      },
    ),
  ).toStrictEqual({ group: "committed", path: "c" });
});

test("once the committed files show no file, the view moves on from the open one to the first file the sidebar lists, as on opening Better Diff", () => {
  fc.assert(
    fc.property(filePath, comparedChanges, hiddenSections, (path, listed, sidebar) => {
      const now = noneShownIn(listed, "committed", path, sidebar.filter);

      expect(
        openAfter({ group: "committed", path }, { ...listed, committed: [path] }, now, sidebar),
      ).toStrictEqual(openAfter(undefined, undefined, now, sidebar));
    }),
    {
      examples: [
        ["a", { ...committed("a"), untracked: ["u"], staged: ["s"] }, nothingHidden],
        ["a", committed("a"), nothingHidden],
      ],
    },
  );
});

test("the file after a committed one is the next the committed files list, and after their only one, the first file the sidebar lists, if any", () => {
  const open: OpenFile = { group: "committed", path: "a" };
  const collapsed: Hidden = { filter: "", collapsed: ["staged"] };

  expect(fileAfter(open, nothingHidden, committed("a", "b"))).toStrictEqual({
    group: "committed",
    path: "b",
  });
  expect(fileAfter(open, nothingHidden, committed("b", "a"))).toStrictEqual({
    group: "committed",
    path: "b",
  });
  expect(fileAfter(open, nothingHidden, { ...committed("a"), staged: ["s"] })).toStrictEqual({
    group: "staged",
    path: "s",
  });
  expect([
    fileAfter(open, collapsed, { ...committed("a"), staged: ["s"] }),
    fileAfter(open, nothingHidden, committed("a")),
  ]).toStrictEqual([undefined, undefined]);
  expect(
    fileAfter(open, nothingHidden, { modified: ["m"], untracked: [], staged: [] }),
  ).toStrictEqual({ group: "modified", path: "m" });
});

test("no committed file is after the only file of the worktree's groups", () => {
  expect(
    fileAfter({ group: "untracked", path: "a" }, nothingHidden, {
      ...committed("c"),
      untracked: ["a"],
    }),
  ).toBeUndefined();
});

test("the file after the open one, of any group, is the one the view moves on to once the open file leaves its group", () => {
  fc.assert(
    fc.property(
      fileGroup,
      filePath,
      comparedChanges,
      hiddenSections,
      (group, path, listed, sidebar) => {
        const others = listed[group].filter((other) => other !== path);
        const all = { ...listed, [group]: [...others, path] };

        expect(fileAfter({ group, path }, sidebar, all)).toStrictEqual(
          openAfter({ group, path }, all, { ...all, [group]: others }, sidebar),
        );
      },
    ),
  );
});

test("the files under the filter are those whose rows the sidebar lists under it, as they are", () => {
  fc.assert(
    fc.property(fc.uniqueArray(filePath), hiddenSections, (paths, { filter }) => {
      const files = paths.map((path, index) => ({ path, index }));
      const [listed] = sidebarGroups(committed(...paths), filter, ["committed"]);

      expect(underFilter(files, filter)).toStrictEqual(
        files.filter(({ path }) => listed?.paths.includes(path) === true),
      );
    }),
  );
});

test("a file's bar says which group it was opened from, and for a file changed since the last review, that it changed, committed or not", () => {
  const statuses = ["MODIFIED", "UNTRACKED", "STAGED", "COMMITTED"];

  expect(fileGroups.map((group) => statusOf(group, false))).toStrictEqual(statuses);
  expect(fileGroups.map((group) => statusOf(group, true))).toStrictEqual([
    ...statuses.slice(0, 3),
    "CHANGED",
  ]);
});
