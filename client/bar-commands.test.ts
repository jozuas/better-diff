import * as fc from "fast-check";
import { expect, test } from "vitest";

import { fileActions, hunkActions, lineActions } from "./actions";
import {
  barCommand,
  fileBarActions,
  hunkBarOf,
  lineBarOf,
  lineCommand,
  withButtons,
} from "./bar-commands";
import type { BarKeys, LineKeys } from "./bar-commands";
import type { BarAt } from "./focus";
import type { OpenFile } from "./groups";
import type { CommandIn } from "./keymap";
import { at } from "./line-cursor";
import type { Cursor, Kind } from "./line-cursor";

const file = { group: "modified", path: "a" } as const;
const barAt: BarAt = [0, 1];

function onRun(): void {}

const bars = {
  part: {
    actions: hunkActions.modified,
    bar: "1:hunk 1",
    target: { group: "modified", paths: [] },
  },
  file: { actions: fileActions.modified, bar: "1:file", target: { group: "modified", paths: [] } },
} as const;

// Records what keys did with focus in a bar or lines, in order.
function recorder() {
  const done: string[] = [];

  return {
    done,
    focus: {
      toBarBy: (from: BarAt, step: 1 | -1) => {
        done.push(`bar ${from.join(",")} ${step}`);
      },
      toFileBy: (from: BarAt, step: 1 | -1) => {
        done.push(`file ${from.join(",")} ${step}`);
      },
      toSidebarFrom: (from?: OpenFile) => {
        done.push(`sidebar from ${from?.path}`);
      },
    },
    controls: {
      press: (button: string) => {
        done.push(`press ${button}`);
      },
    },
    record: (name: string) => () => {
      done.push(name);
    },
  };
}

function barKeys(record: (name: string) => () => void): BarKeys {
  return {
    file,
    at: barAt,
    bars,
    onInto: record("into"),
    onMore: record("more"),
    onMoreFile: record("moreFile"),
    onReviewed: record("reviewed"),
  };
}

test.each<[CommandIn<"bar">, string]>([
  ["down", "bar 0,1 1"],
  ["up", "bar 0,1 -1"],
  ["fileDown", "file 0,1 1"],
  ["fileUp", "file 0,1 -1"],
  ["out", "sidebar from a"],
  ["into", "into"],
  ["more", "more"],
  ["moreFile", "moreFile"],
  ["reviewed", "reviewed"],
  ["stage", "press 1:hunk 1:stage"],
  ["discard", "press 1:hunk 1:discard"],
  ["stageFile", "press 1:file:stage"],
  ["discardFile", "press 1:file:discard"],
])("in a bar, %s does %s", (command, did) => {
  const { done, focus, controls, record } = recorder();

  expect(barCommand(command, true, barKeys(record), focus, controls)).toBe(true);
  expect(done).toStrictEqual([did]);
});

test("in a bar, Enter presses a button with focus inside it rather than run the bar's action, and the other keys act the same either way", () => {
  fc.assert(
    fc.property(
      fc.constantFrom<CommandIn<"bar">>(
        "down",
        "up",
        "fileDown",
        "fileUp",
        "out",
        "into",
        "more",
        "moreFile",
        "reviewed",
        "discard",
        "stageFile",
        "discardFile",
      ),
      (command) => {
        const inside = recorder();
        const own = recorder();

        expect(
          barCommand(command, false, barKeys(inside.record), inside.focus, inside.controls),
        ).toBe(barCommand(command, true, barKeys(own.record), own.focus, own.controls));
        expect(inside.done).toStrictEqual(own.done);
      },
    ),
  );

  const { done, focus, controls, record } = recorder();

  expect(barCommand("stage", false, barKeys(record), focus, controls)).toBe(false);
  expect(done).toStrictEqual([]);
});

test("a bar without something to move into, or more to show or hide, of a file that can't be marked, does nothing with →, E, Shift+E or V", () => {
  const { done, focus, controls } = recorder();

  expect(barCommand("into", true, { file, at: barAt, bars }, focus, controls)).toBe(false);
  expect(barCommand("more", true, { file, at: barAt, bars }, focus, controls)).toBe(false);
  expect(barCommand("moreFile", true, { file, at: barAt, bars }, focus, controls)).toBe(false);
  expect(barCommand("reviewed", true, { file, at: barAt, bars }, focus, controls)).toBe(false);
  expect(done).toStrictEqual([]);
});

const kinds: Kind[] = ["context", "removed", "added", "context"];

// What keys with lines selected act with, from the cursor, the line `level` finds on the other side.
function lineKeys(
  cursor: Cursor,
  record: (name: string) => () => void,
  done: string[],
  level?: number,
): LineKeys {
  return {
    at: barAt,
    kinds,
    cursor,
    bars,
    select: ({ anchor, head, side }) => {
      done.push(`select ${anchor}-${head} ${String(side)}`);
    },
    onPast: (step) => {
      done.push(`past ${step}`);
    },
    level: (lines) => {
      done.push(`level of ${lines.join(",")}`);

      return level;
    },
    onLeave: record("leave"),
    onMore: record("more"),
    onMoreFile: record("moreFile"),
    onReviewed: record("reviewed"),
    onComment: record("comment"),
  };
}

test.each<[CommandIn<"lines">, Cursor, string[]]>([
  ["down", at(1), ["select 2-2 undefined"]],
  ["up", at(1), ["select 0-0 undefined"]],
  ["down", at(3), ["past 1"]],
  ["up", at(0), ["past -1"]],
  ["down", at(1, "old"), ["select 3-3 old"]],
  ["extendDown", { anchor: 1, head: 1, side: undefined }, ["select 1-2 undefined"]],
  ["extendUp", { anchor: 2, head: 1, side: undefined }, ["select 2-0 undefined"]],
  ["extendDown", at(3, "new"), ["select 3-3 new"]],
  ["left", at(1), ["leave"]],
  ["right", at(1), []],
  ["left", at(1, "old"), ["leave"]],
  ["right", at(2, "new"), []],
  ["right", at(1, "old"), ["level of 0,2,3", "select 2-2 new"]],
  ["left", at(2, "new"), ["level of 0,1,3", "select 2-2 old"]],
  ["leave", at(1), ["leave"]],
  ["more", at(1), ["more"]],
  ["moreFile", at(1), ["moreFile"]],
  ["reviewed", at(1), ["reviewed"]],
  ["fileDown", at(1), ["file 0,1 1"]],
  ["fileUp", at(1), ["file 0,1 -1"]],
  ["comment", at(1), ["comment"]],
  ["stage", at(1), ["press 1:hunk 1:stage"]],
  ["discard", at(1), ["press 1:hunk 1:discard"]],
  ["stageFile", at(1), ["press 1:file:stage"]],
  ["discardFile", at(1), ["press 1:file:discard"]],
])("with lines selected, %s from %o does %o", (command, cursor, did) => {
  const { done, focus, controls, record } = recorder();

  expect(lineCommand(command, true, lineKeys(cursor, record, done, 2), focus, controls)).toBe(true);
  expect(done).toStrictEqual(did);
});

test("with lines selected in a file that can't be marked as reviewed, V does nothing", () => {
  const { done, focus, controls, record } = recorder();
  const keys = { ...lineKeys(at(1), record, done), onReviewed: undefined };

  expect(lineCommand("reviewed", true, keys, focus, controls)).toBe(false);
  expect(done).toStrictEqual([]);
});

test("side by side, ← and → select nothing on the other side while it has no line level with the one selected", () => {
  const { done, focus, controls, record } = recorder();

  expect(lineCommand("right", true, lineKeys(at(1, "old"), record, done), focus, controls)).toBe(
    true,
  );
  expect(done).toStrictEqual(["level of 0,2,3"]);
});

test("with lines selected, Enter presses a button with focus inside the bar rather than run their action, and the other keys act the same either way", () => {
  fc.assert(
    fc.property(
      fc.constantFrom<CommandIn<"lines">>(
        "down",
        "up",
        "extendDown",
        "extendUp",
        "left",
        "right",
        "leave",
        "more",
        "moreFile",
        "reviewed",
        "fileDown",
        "fileUp",
        "comment",
        "discard",
        "stageFile",
        "discardFile",
      ),
      fc.constantFrom(at(1), at(3, "new"), at(1, "old")),
      (command, cursor) => {
        const inside = recorder();
        const own = recorder();

        expect(
          lineCommand(
            command,
            false,
            lineKeys(cursor, inside.record, inside.done, 2),
            inside.focus,
            inside.controls,
          ),
        ).toBe(
          lineCommand(
            command,
            true,
            lineKeys(cursor, own.record, own.done, 2),
            own.focus,
            own.controls,
          ),
        );
        expect(inside.done).toStrictEqual(own.done);
      },
    ),
  );

  const { done, focus, controls, record } = recorder();

  expect(lineCommand("stage", false, lineKeys(at(1), record, done), focus, controls)).toBe(false);
  expect(done).toStrictEqual([]);
});

test("a hunk's bar acts on its lines, and while lines in it are selected, on those", () => {
  const hunk = {
    oldStart: 1,
    newStart: 1,
    lines: kinds.map((kind) => ({ kind, text: kind, newline: true, runs: [] })),
  };

  const selection = { file: 0, hunk: 2, first: 1, last: 3, side: "new" } as const;

  expect(hunkBarOf(file, { version: "2", index: 2, name: "a7", hunk }, onRun)).toStrictEqual({
    actions: hunkActions.modified,
    bar: "a7:hunk",
    target: { file, version: "2", lines: [0, 1, 2, 3].map((line) => ({ hunk: 2, line })) },
    onRun,
  });
  expect(lineBarOf(file, { version: "2", name: "a7", hunk }, selection, onRun)).toStrictEqual({
    actions: lineActions.modified,
    bar: "a7:lines 1-3 new",
    target: { file, version: "2", lines: [2, 3].map((line) => ({ hunk: 2, line })) },
    onRun,
  });
  expect(
    lineBarOf(file, { version: "2", name: "a7", hunk }, [selection][1], onRun),
  ).toBeUndefined();
});

test("a file's bar has buttons where there's something to do with the file: once its diff is read, and not for one that's committed", () => {
  const diff = { version: "1", kind: "text" } as const;
  const bar = fileBarActions(file, diff, onRun);

  expect(withButtons(bar)).toBe(bar);
  expect(bar?.actions).not.toHaveLength(0);
  expect(withButtons(fileBarActions(file, undefined, onRun))).toBeUndefined();
  expect(
    withButtons(fileBarActions({ group: "committed", path: "a" }, diff, onRun)),
  ).toBeUndefined();
});
