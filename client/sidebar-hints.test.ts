import * as fc from "fast-check";
import { expect, test } from "vitest";

import { bothWays, elsewhere, leading, reviewing, said, someWays } from "../test/hints";
import { fileActions, groupActions } from "./actions";
import type { GroupName } from "./groups";
import type { Acted } from "./key-hints";
import type { MarkingText } from "./marks";
import { sidebarHintsIn } from "./sidebar-hints";
import type { RowWays } from "./sidebar-hints";

// The file can be marked as reviewed, with others beside it, and rows and headings on both sides.
const mark = "Reviewed" as const;
const others = true;
const beside = { moves: bothWays, groups: bothWays };

// The actions, on the buttons of a bar.
function on(actions: Acted["actions"]): Acted {
  return { actions, bar: "bar" };
}

test.each<[GroupName, string[]]>([
  ["modified", ["Enter: Stage", "Backspace: Discard"]],
  ["untracked", ["Enter: Stage", "Backspace: Delete"]],
  ["staged", ["Enter: Unstage"]],
])(
  "a %s file's row has the keys of its actions, Enter's first, then those that move focus, with those a review goes on by, and those that select other files only beside any",
  (name, acting) => {
    const part = on(fileActions[name]);
    const row = [...acting, "V: Reviewed", "↓ ↑: Move", "→: Diff", ...reviewing];

    expect(said(sidebarHintsIn.row({ part, others, mark, ...beside }, false))).toStrictEqual([
      ...row,
      "Shift+↓ Shift+↑: Select",
      "Alt+↓ Alt+↑: Group",
      ...elsewhere,
    ]);
    expect(said(sidebarHintsIn.row({ part, others: false, mark, ...beside }, false))).toStrictEqual(
      [...row, "Alt+↓ Alt+↑: Group", ...elsewhere],
    );
  },
);

// The hints of a file's row with the actions, on a Mac.
function rowOf(actions: Acted["actions"], marking?: MarkingText): string[] {
  return said(sidebarHintsIn.row({ part: on(actions), others, mark: marking, ...beside }, true));
}

test("an action Enter runs is hinted before one Backspace runs, whichever its buttons have first, and a row without actions, in a file that can't be marked, has only the keys that move focus", () => {
  const stage = { operation: "stage", label: "Stage Selected" } as const;
  const discard = { operation: "discard", label: "Discard Selected" } as const;
  const ordered = ["↩: Stage Selected", "⌫: Discard Selected"];

  expect(rowOf([stage, discard], mark).slice(0, 2)).toStrictEqual(ordered);
  expect(rowOf([discard, stage], mark).slice(0, 2)).toStrictEqual(ordered);
  expect(rowOf([])[0]).toBe("↓ ↑: Move");
});

test("the key of an action says which button it presses, which may ask before it does it", () => {
  const { modified } = fileActions;

  const hints = sidebarHintsIn.row(
    { part: { actions: modified, bar: "row" }, others, mark, ...beside },
    false,
  );

  expect(hints.slice(0, 3)).toStrictEqual([
    { keys: "Enter", does: "Stage", button: "row:stage" },
    { keys: "Backspace", does: "Discard", button: "row:discard" },
    { keys: "V", does: "Reviewed" },
  ]);
});

test("a group's heading has Enter, which opens it, its actions' keys with Shift while it has any, ← and → as they do expanded or collapsed", () => {
  expect(
    said(
      sidebarHintsIn.heading({ file: on(groupActions.modified), expanded: true, ...beside }, false),
    ),
  ).toStrictEqual([
    "Enter: Open",
    "Shift+Enter: Stage All",
    "Shift+Backspace: Discard All",
    "←: Collapse",
    "→: Diff",
    "↓ ↑: Move",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
  expect(
    said(sidebarHintsIn.heading({ file: undefined, expanded: false, ...beside }, false)),
  ).toStrictEqual([
    "Enter: Open",
    "→: Expand",
    "↓ ↑: Move",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
});

test("the filter has the first of the keys that move to the first file, while it lists any, and Escape, which clears it, or once it's empty moves back to the file list", () => {
  expect(said(sidebarHintsIn.filterInput({ empty: false, first: true }, false))).toStrictEqual([
    "↓: First file",
    "Esc: Clear",
    "Ctrl+F: Find",
  ]);
  expect(said(sidebarHintsIn.filterInput({ empty: true, first: true }, false))).toStrictEqual([
    "↓: First file",
    "Esc: File list",
    "Ctrl+F: Find",
  ]);
  expect(said(sidebarHintsIn.filterInput({ empty: false, first: false }, false))).toStrictEqual([
    "Esc: Clear",
    "Ctrl+F: Find",
  ]);
});

test("a commit's row has the keys that move focus, select more commits or none, and pick what's compared, and none that act", () => {
  const rest = ["Esc: All commits", ...reviewing, "Alt+↓ Alt+↑: Group", ...elsewhere];

  expect(
    said(sidebarHintsIn.commit({ ranged: false, others: true, ...beside }, false)),
  ).toStrictEqual(["↓ ↑: Move", "→: Diff", "Shift+↓ Shift+↑: Select", ...rest]);
  expect(
    said(sidebarHintsIn.commit({ ranged: false, others: false, ...beside }, false)),
  ).toStrictEqual(["↓ ↑: Move", "→: Diff", ...rest]);
});

test("the Escape key on the row of one of several commits selected is said to select just the one", () => {
  const one = said(sidebarHintsIn.commit({ ranged: false, others: true, ...beside }, false));

  expect(
    said(sidebarHintsIn.commit({ ranged: true, others: true, ...beside }, false)),
  ).toStrictEqual(one.with(one.indexOf("Esc: All commits"), "Esc: One commit"));
});

test("the row that lists more commits has Enter, which presses it, and the keys that move focus", () => {
  expect(said(sidebarHintsIn.moreCommits(beside, false))).toStrictEqual([
    "Enter: Show more",
    "↓ ↑: Move",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
});

test("the uncommitted changes' row has the keys that move focus, and none that act", () => {
  expect(said(sidebarHintsIn.uncommitted(beside, false))).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
});

test("on a Mac, the keys of commits' rows, and those that work anywhere, are written in its symbols", () => {
  expect(
    said(sidebarHintsIn.commit({ ranged: false, others: true, ...beside }, true)),
  ).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    "⇧↓ ⇧↑: Select",
    "Esc: All commits",
    "R: Swap back",
    "A: Review",
    "T: Threads",
    "N: Comments",
    "⌥↓ ⌥↑: Group",
    "⇧G: Send threads",
    "U: Restore",
    "P: Pull request",
    "/: Filter",
    "⌘F: Find",
    "F: Files",
    "C: Commits",
    "[ ]: Commit",
    "S: Sidebar",
    "B: Base",
    "H: Head",
    "R: Swap",
  ]);
  expect(said(sidebarHintsIn.moreCommits(beside, true))[0]).toBe("↩: Show more");
  expect(said(sidebarHintsIn.uncommitted(beside, true))).toContain("⌥↓ ⌥↑: Group");
});

test("each row and heading has the arrows that move focus on only the ways they lead somewhere", () => {
  const { modified } = fileActions;

  fc.assert(
    fc.property(someWays, someWays, (moves, groups) => {
      for (const hintsOf of [
        (ways: RowWays) => sidebarHintsIn.row({ part: on(modified), others, mark, ...ways }, false),
        (ways: RowWays) =>
          sidebarHintsIn.heading({ file: undefined, expanded: true, ...ways }, false),
        (ways: RowWays) => sidebarHintsIn.commit({ ranged: false, others, ...ways }, false),
        (ways: RowWays) => sidebarHintsIn.uncommitted(ways, false),
        (ways: RowWays) => sidebarHintsIn.moreCommits(ways, false),
      ]) {
        const all = said(hintsOf(beside));

        expect(said(hintsOf({ moves, groups }))).toStrictEqual(
          leading(leading(all, "Move", moves), "Group", groups),
        );
      }
    }),
  );
});
