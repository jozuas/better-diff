import * as fc from "fast-check";
import { expect, test } from "vitest";

import { bothWays, elsewhere, reviewing, said } from "../test/hints";
import { keys } from "../test/keys";
import { fileActions, groupActions, hunkActions, lineActions, modeActions } from "./actions";
import { diffHintsIn } from "./diff-hints";
import type { GroupName } from "./groups";
import { hintsIn, keeping } from "./key-hints";
import type { Acted, Hint } from "./key-hints";
import { chordText } from "./keymap";
import { sidebarHintsIn } from "./sidebar-hints";

// Files shows, and the file can be marked as reviewed, with others beside it.
const list = "files" as const;
const mark = "Reviewed" as const;
const others = true;

// The actions, on the buttons of a bar.
function on(actions: Acted["actions"]): Acted {
  return { actions, bar: "bar" };
}

const group = fc.constantFrom<GroupName>("modified", "untracked", "staged");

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
  const beside = { list, mark, moves: bothWays, files: bothWays };
  const rows = { moves: bothWays, groups: bothWays };
  const acted = { part: on(hunkActions[name]), file, ...beside, more: true, moreFile: true };
  const lines = { commentable: true, widens: true, crosses: "old" } as const;

  return [
    ...sidebarHintsIn.row({ part: file, others, mark, ...rows }, mac),
    ...sidebarHintsIn.heading({ file: on(groupActions[name]), expanded: true, ...rows }, mac),
    ...sidebarHintsIn.heading({ file: on(groupActions[name]), expanded: false, ...rows }, mac),
    ...sidebarHintsIn.filterInput({ empty: true, first: true }, mac),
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
