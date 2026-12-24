import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keys } from "../test/keys";
import { fileActions, groupActions, hunkActions, lineActions, modeActions } from "./actions";
import type { GroupName } from "./groups";
import { hintsIn, hintsWhile } from "./key-hints";
import type { Hint } from "./key-hints";
import { chordText } from "./keymap";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys: written, does }) => `${written}: ${does}`);
}

// What every place but the filter and the find bar ends its hints with.
const anywhere = [
  "A: Review",
  "/: Filter",
  "Ctrl+F: Find",
  "F: Files",
  "C: Commits",
  "S: Sidebar",
  "B: Base",
  "H: Head",
  "R: Swap",
];

// Files shows, and the file can be marked as reviewed.
const list = "files";
const markable = true;

// The lines selected show side by side, and can be commented on.
const lineKeys = { sideBySide: true, commentable: true };

// The keys that move focus from a bar.
const fromBar = ["↓ ↑: Move", "Alt+↓ Alt+↑: File", "←: File list", ...anywhere];

const group = fc.constantFrom<GroupName>("modified", "untracked", "staged");

test.each<[GroupName, string[]]>([
  ["modified", ["Enter: Stage", "Backspace: Discard"]],
  ["untracked", ["Enter: Stage", "Backspace: Delete"]],
  ["staged", ["Enter: Unstage"]],
])(
  "a %s file's row has the keys of its actions, Enter's first, and then those that move focus",
  (name, acting) => {
    expect(said(hintsIn.row({ part: fileActions[name], markable }, false))).toStrictEqual([
      ...acting,
      "V: Reviewed",
      "↓ ↑: Move",
      "→: Diff",
      "Shift+↓ Shift+↑: Select",
      "Alt+↓ Alt+↑: Group",
      ...anywhere,
    ]);
  },
);

test("an action Enter runs is hinted before one Backspace runs, whichever its buttons have first, and a row without actions has only the keys that move focus", () => {
  const stage = { operation: "stage", label: "Stage Selected" } as const;
  const discard = { operation: "discard", label: "Discard Selected" } as const;

  expect(said(hintsIn.row({ part: [stage, discard], markable }, true)).slice(0, 2)).toStrictEqual([
    "↩: Stage Selected",
    "⌫: Discard Selected",
  ]);
  expect(said(hintsIn.row({ part: [discard, stage], markable }, true)).slice(0, 2)).toStrictEqual([
    "↩: Stage Selected",
    "⌫: Discard Selected",
  ]);
  expect(said(hintsIn.row({ part: [], markable: false }, true))[0]).toBe("↓ ↑: Move");
});

test("a group's heading has Enter, which opens it, its actions' keys with Shift while it has any, and ← and → as they do expanded or collapsed", () => {
  expect(
    said(hintsIn.heading({ file: groupActions.modified, expanded: true }, false)),
  ).toStrictEqual([
    "Enter: Open",
    "Shift+Enter: Stage All",
    "Shift+Backspace: Discard All",
    "←: Collapse",
    "→: Diff",
    "↓ ↑: Move",
    "Alt+↓ Alt+↑: Group",
    ...anywhere,
  ]);
  expect(said(hintsIn.heading({ file: undefined, expanded: false }, true))).toStrictEqual([
    "↩: Open",
    "→: Expand",
    "↓ ↑: Move",
    "⌥↓ ⌥↑: Group",
    "A: Review",
    "/: Filter",
    "⌘F: Find",
    "F: Files",
    "C: Commits",
    "S: Sidebar",
    "B: Base",
    "H: Head",
    "R: Swap",
  ]);
});

test("the filter has the first of the keys that move to the first file, and Escape, which clears it, or once it's empty moves back to the file list", () => {
  expect(said(hintsIn.filterInput(false, false))).toStrictEqual([
    "↓: First file",
    "Esc: Clear",
    "Ctrl+F: Find",
  ]);
  expect(said(hintsIn.filterInput(true, false))).toStrictEqual([
    "↓: First file",
    "Esc: File list",
    "Ctrl+F: Find",
  ]);
});

test("a file's bar has its actions' keys, once its diff is read, and E while it shows or hides the diff", () => {
  const { untracked } = fileActions;

  expect(
    said(hintsIn.fileBar({ part: untracked, more: "Show diff", list, markable }, false)),
  ).toStrictEqual(["Enter: Stage", "Backspace: Delete", "V: Reviewed", "E: Show diff", ...fromBar]);
  expect(
    said(hintsIn.fileBar({ part: undefined, more: undefined, list, markable }, false)),
  ).toStrictEqual(["V: Reviewed", ...fromBar]);
});

test("a mode change's bar has its actions' keys, and its file's with Shift, named as the file's", () => {
  expect(
    said(
      hintsIn.modeBar(
        { part: modeActions.staged, file: fileActions.staged, list, markable },
        false,
      ),
    ),
  ).toStrictEqual([
    "Enter: Unstage Mode Change",
    "Shift+Enter: Unstage File",
    "V: Reviewed",
    ...fromBar,
  ]);
});

test("a hunk's bar has its actions' keys, its file's with Shift, and those that select its lines and show more of the file", () => {
  expect(
    said(hintsIn.hunk("modified", { ...lineKeys, selected: false, list, markable }, false)),
  ).toStrictEqual([
    "Enter: Stage Hunk",
    "Backspace: Discard Hunk",
    "Shift+Enter: Stage File",
    "Shift+Backspace: Discard File",
    "V: Reviewed",
    "→: Lines",
    "E: Lines above",
    "Shift+E: Entire file",
    ...fromBar,
  ]);
});

test("a hunk's selected lines have their actions' keys, M only where a comment can be on them, those that move and widen the selection, and ← and → only side by side", () => {
  const shown = { selected: true, commentable: true, list, markable } as const;
  const inline = said(hintsIn.hunk("untracked", { ...shown, sideBySide: false }, false));

  expect(inline).toStrictEqual([
    "Enter: Stage Lines",
    "Backspace: Discard Lines",
    "M: Comment",
    "Shift+↓ Shift+↑: Select",
    "↓ ↑: Move",
    "Esc: Hunk",
    "Shift+Enter: Stage File",
    "Shift+Backspace: Delete File",
    "V: Reviewed",
    "E: Lines above",
    "Shift+E: Entire file",
    ...anywhere,
  ]);
  expect(said(hintsIn.hunk("untracked", { ...shown, sideBySide: true }, false))).toStrictEqual([
    ...inline.slice(0, 5),
    "← →: Side",
    ...inline.slice(5),
  ]);
  expect(
    said(hintsIn.hunk("untracked", { ...shown, sideBySide: false, commentable: false }, false)),
  ).toStrictEqual(inline.filter((hint) => hint !== "M: Comment"));
});

test("no place in a file that can't be marked as reviewed has the key that marks it", () => {
  const acted = { part: hunkActions.committed, file: fileActions.committed };
  const none = { markable: false };

  for (const hints of [
    hintsIn.row({ part: fileActions.committed, ...none }, false),
    hintsIn.fileBar({ part: undefined, more: undefined, list, ...none }, false),
    hintsIn.modeBar({ ...acted, list, ...none }, false),
    hintsIn.hunkBar({ ...acted, list, ...none }, false),
    hintsIn.lines({ ...acted, ...lineKeys, ...none }, false),
  ]) {
    expect(said(hints)).not.toContain("V: Reviewed");
  }
});

test("a hunk's hints are its bar's, or its selected lines', of its file's group's actions", () => {
  fc.assert(
    fc.property(
      group,
      fc.record({ sideBySide: fc.boolean(), commentable: fc.boolean() }),
      fc.record({ markable: fc.boolean() }),
      fc.boolean(),
      (name, lines, file, mac) => {
        const acted = { part: hunkActions[name], file: fileActions[name], ...file };
        const shown = { ...lines, ...file };

        expect(hintsIn.hunk(name, { selected: false, list, ...shown }, mac)).toStrictEqual(
          hintsIn.hunkBar({ ...acted, list }, mac),
        );
        expect(hintsIn.hunk(name, { selected: true, list, ...shown }, mac)).toStrictEqual(
          hintsIn.lines({ ...acted, ...lines, part: lineActions[name] }, mac),
        );
      },
    ),
  );
});

test("the find bar has its own keys, and nowhere in the panel, the first arrow and the keys that work anywhere", () => {
  expect(said(hintsIn.findBar(true))).toStrictEqual([
    "↩: Next",
    "⇧↩: Previous",
    "⌥C: Match case",
    "Esc: Close",
  ]);
  expect(said(hintsIn.findBar(false))[0]).toBe("Enter: Next");
  expect(said(hintsIn.nowhere({ list, hidden: false }, false))).toStrictEqual([
    "↓: File list",
    ...anywhere,
  ]);
});

test.each<["files" | "commits" | undefined]>([["files"], ["commits"], [undefined]])(
  "nowhere in the panel while the sidebar is hidden, with %s in it, the first arrow moves focus into the diff",
  (shown) => {
    expect(said(hintsIn.nowhere({ list: shown, hidden: true }, false))).toStrictEqual([
      "↓: Diff",
      ...anywhere,
    ]);
  },
);

test("without tabs in the sidebar, the keys that move focus to it name the file list, as with Files showing", () => {
  const [none]: ("files" | "commits")[] = [];
  const acted = { part: hunkActions.modified, file: fileActions.modified, markable };

  expect(hintsIn.nowhere({ list: none, hidden: false }, false)).toStrictEqual(
    hintsIn.nowhere({ list, hidden: false }, false),
  );
  expect(hintsIn.hunkBar({ ...acted, list: none }, false)).toStrictEqual(
    hintsIn.hunkBar({ ...acted, list }, false),
  );
});

test("the keys that move focus to the sidebar name what its tab that shows lists: the commits, while Commits shows", () => {
  const commits = { list: "commits", markable } as const;
  const acted = { part: hunkActions.committed, file: fileActions.committed };

  expect(said(hintsIn.nowhere({ list: "commits", hidden: false }, false))).toStrictEqual([
    "↓: Commit list",
    ...anywhere,
  ]);

  for (const hints of [
    hintsIn.fileBar({ part: undefined, more: undefined, ...commits }, false),
    hintsIn.modeBar({ ...acted, ...commits }, false),
    hintsIn.hunkBar({ ...acted, ...commits }, false),
    hintsIn.hunk("committed", { ...lineKeys, selected: false, ...commits }, false),
  ]) {
    expect(said(hints)).toContain("←: Commit list");
    expect(said(hints)).not.toContain("←: File list");
  }
});

// Every hint each place shows on the computer, whatever its file's group.
function everyHint(name: GroupName, mac: boolean): Hint[] {
  const acted = { part: hunkActions[name], file: fileActions[name], markable };

  return [
    ...hintsIn.row({ part: fileActions[name], markable }, mac),
    ...hintsIn.heading({ file: groupActions[name], expanded: true }, mac),
    ...hintsIn.heading({ file: groupActions[name], expanded: false }, mac),
    ...hintsIn.filterInput(true, mac),
    ...hintsIn.fileBar({ part: fileActions[name], more: "Show diff", list, markable }, mac),
    ...hintsIn.modeBar({ ...acted, part: modeActions[name], list }, mac),
    ...hintsIn.hunk(name, { ...lineKeys, selected: false, list, markable }, mac),
    ...hintsIn.hunk(name, { ...lineKeys, selected: true, list, markable }, mac),
    ...hintsIn.findBar(mac),
    ...hintsIn.picker({ branch: "refs/heads/fix-login", base: null }, mac),
    ...hintsIn.nowhere({ list, hidden: false }, mac),
    ...hintsIn.nowhere({ list: "commits", hidden: true }, mac),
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

test("the review's key is hinted only while comments are pending, and the others whether or not any is", () => {
  const nowhere = hintsIn.nowhere({ list, hidden: false }, false);

  expect(said(hintsWhile(true, nowhere))).toStrictEqual(["↓: File list", ...anywhere]);
  expect(said(hintsWhile(false, nowhere))).toStrictEqual([
    "↓: File list",
    ...anywhere.filter((written) => written !== "A: Review"),
  ]);
});
