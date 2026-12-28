import * as fc from "fast-check";
import { expect, test } from "vitest";

import { elsewhere, reviewing, said } from "../test/hints";
import { keys } from "../test/keys";
import { fileActions, groupActions, hunkActions, lineActions, modeActions } from "./actions";
import { diffHintsIn } from "./diff-hints";
import type { GroupName } from "./groups";
import { hintsIn, keeping } from "./key-hints";
import type { Acted, Hint } from "./key-hints";
import { chordText } from "./keymap";
import type { MarkingText } from "./marks";

// Files shows, and the file can be marked as reviewed, with others beside it.
const list = "files" as const;
const mark = "Reviewed" as const;
const others = true;

// The actions, on the buttons of a bar.
function on(actions: Acted["actions"]): Acted {
  return { actions, bar: "bar" };
}

const group = fc.constantFrom<GroupName>("modified", "untracked", "staged");

test.each<[GroupName, string[]]>([
  ["modified", ["Enter: Stage", "Backspace: Discard"]],
  ["untracked", ["Enter: Stage", "Backspace: Delete"]],
  ["staged", ["Enter: Unstage"]],
])(
  "a %s file's row has the keys of its actions, Enter's first, then those that move focus, with those a review goes on by, and those that select other files only beside any",
  (name, acting) => {
    const part = on(fileActions[name]);
    const row = [...acting, "V: Reviewed", "↓ ↑: Move", "→: Diff", ...reviewing];

    expect(said(hintsIn.row({ part, others, mark }, false))).toStrictEqual([
      ...row,
      "Shift+↓ Shift+↑: Select",
      "Alt+↓ Alt+↑: Group",
      ...elsewhere,
    ]);
    expect(said(hintsIn.row({ part, others: false, mark }, false))).toStrictEqual([
      ...row,
      "Alt+↓ Alt+↑: Group",
      ...elsewhere,
    ]);
  },
);

// The hints of a file's row with the actions, on a Mac.
function rowOf(actions: Acted["actions"], marking?: MarkingText): string[] {
  return said(hintsIn.row({ part: on(actions), others, mark: marking }, true));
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
  const hints = hintsIn.row({ part: { actions: modified, bar: "row" }, others, mark }, false);

  expect(hints.slice(0, 3)).toStrictEqual([
    { keys: "Enter", does: "Stage", button: "row:stage" },
    { keys: "Backspace", does: "Discard", button: "row:discard" },
    { keys: "V", does: "Reviewed" },
  ]);
});

test("a group's heading has Enter, which opens it, its actions' keys with Shift while it has any, ← and → as they do expanded or collapsed, and those that move to another only where there's one", () => {
  expect(
    said(hintsIn.heading({ file: on(groupActions.modified), expanded: true, others }, false)),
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
    said(hintsIn.heading({ file: undefined, expanded: false, others: false }, false)),
  ).toStrictEqual(["Enter: Open", "→: Expand", "↓ ↑: Move", ...reviewing, ...elsewhere]);
});

test("the filter has the first of the keys that move to the first file, while it lists any, and Escape, which clears it, or once it's empty moves back to the file list", () => {
  expect(said(hintsIn.filterInput({ empty: false, first: true }, false))).toStrictEqual([
    "↓: First file",
    "Esc: Clear",
    "Ctrl+F: Find",
  ]);
  expect(said(hintsIn.filterInput({ empty: true, first: true }, false))).toStrictEqual([
    "↓: First file",
    "Esc: File list",
    "Ctrl+F: Find",
  ]);
  expect(said(hintsIn.filterInput({ empty: false, first: false }, false))).toStrictEqual([
    "Esc: Clear",
    "Ctrl+F: Find",
  ]);
});

test("the find bar has its own keys, those that go from match to match only while there are any", () => {
  const rest = ["⌥C: Match case", "Esc: Close"];

  expect(said(hintsIn.findBar(true, true))).toStrictEqual(["↩: Next", "⇧↩: Previous", ...rest]);
  expect(said(hintsIn.findBar(false, true))).toStrictEqual(rest);
  expect(said(hintsIn.findBar(true, false))[0]).toBe("Enter: Next");
});

test.each<["files" | "commits" | undefined, string]>([
  ["files", "File list"],
  ["commits", "Commit list"],
  [undefined, "File list"],
])(
  "nowhere in the panel, with %s in the sidebar, the first arrow moves focus to its %s, or while it's hidden, into the diff",
  (shown, name) => {
    const rest = [...reviewing, ...elsewhere];

    expect(said(hintsIn.nowhere({ list: shown, hidden: false }, false))).toStrictEqual([
      `↓: ${name}`,
      ...rest,
    ]);
    expect(said(hintsIn.nowhere({ list: shown, hidden: true }, false))).toStrictEqual([
      "↓: Diff",
      ...rest,
    ]);
  },
);

test("the key that takes back what a button asks keeps what it would lose", () => {
  expect(said(keeping(false))).toStrictEqual(["Esc: Keep"]);
});

// Every hint each place shows on the computer, whatever its file's group.
function everyHint(name: GroupName, mac: boolean): Hint[] {
  const file = on(fileActions[name]);
  const acted = { part: on(hunkActions[name]), file, list, mark, more: true, moreFile: true };
  const lines = { commentable: true, widens: true, moves: true, crosses: "old" } as const;
  const beside = { list, mark, moves: true, files: true };

  return [
    ...hintsIn.row({ part: file, others, mark }, mac),
    ...hintsIn.heading({ file: on(groupActions[name]), expanded: true, others }, mac),
    ...hintsIn.heading({ file: on(groupActions[name]), expanded: false, others }, mac),
    ...hintsIn.filterInput({ empty: true, first: true }, mac),
    ...diffHintsIn.fileBar({ part: file, more: "Show diff", ...beside }, mac),
    ...diffHintsIn.modeBar({ ...acted, part: on(modeActions[name]) }, mac),
    ...diffHintsIn.hunkBar({ ...acted, isTall: true }, mac),
    ...diffHintsIn.lines({ ...acted, part: on(lineActions[name]) }, lines, mac),
    ...hintsIn.findBar(true, mac),
    ...hintsIn.picker(2, { branch: "refs/heads/fix-login", base: null }, mac),
    ...hintsIn.nowhere({ list, hidden: false }, mac),
    ...hintsIn.nowhere({ list: "commits", hidden: true }, mac),
    ...keeping(mac),
  ];
}

// How each of the keymap's keys is written on the computer, a Mac or another.
function writtenOn(mac: boolean): Set<string> {
  return new Set(
    keys
      .filter(([, { mac: only }]) => only === undefined || only === mac)
      .map(([, chord]) => chordText(chord, mac)),
  );
}

test("every key a hint shows is one of the keymap's, as it's written on the computer, and every hint says what its keys do", () => {
  fc.assert(
    fc.property(group, fc.boolean(), (name, mac) => {
      const written = writtenOn(mac);

      for (const { keys: shown, does } of everyHint(name, mac)) {
        expect(shown.split(" ").filter((key) => !written.has(key))).toStrictEqual([]);
        expect(does.trim()).not.toBe("");
      }
    }),
  );
});
