import { expect, test } from "vitest";

import { fileActions } from "./actions";
import { fileBarActions, fileBarKeys, shownBare, shownByMore } from "./bar-commands";
import { fileBar } from "./focus";

const file = { group: "modified", path: "a" } as const;

function onRun(): void {}

function onExpand(): void {}

function onReviewed(): void {}

function onToggle(): void {}

test("a file's bar has the actions on a file whose diff is of its kind", () => {
  expect(fileBarActions(file, { version: "2", kind: "submodule" }, onRun)?.actions).toStrictEqual([
    { operation: "stage", label: "Stage", icon: "Plus" },
  ]);
  expect(fileBarActions(file, { version: "2", kind: "repository" }, onRun)?.actions).toStrictEqual(
    [],
  );
});

// What E and V do in the bar of a file that's marked as reviewed, or not.
const barContext = { reviewed: false, onReviewed, onExpand };

test("a file's bar acts on all of the file once its diff is read, and shows a collapsed diff's lines with E", () => {
  const read = { version: "2", hunks: [], collapsed: "large" as const };
  const actions = fileBarActions(file, read, onRun);

  expect(actions).toStrictEqual({
    actions: fileActions.modified,
    bar: "2:file",
    target: { file, version: "2" },
    onRun,
  });
  expect(fileBarActions(file, [read][1], onRun)).toBeUndefined();
  expect(fileBarKeys(file, 3, actions, { ...barContext, diff: read })).toStrictEqual({
    file,
    at: [3, fileBar],
    bars: { part: actions, file: actions },
    onMore: onExpand,
    onReviewed,
  });
  expect(fileBarKeys(file, 3, actions, { ...barContext, diff: {} }).onMore).toBeUndefined();
  expect(fileBarKeys(file, 3, actions, { ...barContext, diff: [{}][1] }).onMore).toBeUndefined();
});

test.each([
  ["marks it as reviewed, while it isn't", false, onReviewed],
  ["unmarks it, while it is", true, onReviewed],
  ["does nothing, while it can't be marked", undefined, undefined],
])("in a file's bar, V %s", (_, reviewed, does) => {
  const context = { ...barContext, diff: {}, reviewed };

  expect(fileBarKeys(file, 3, undefined, context).onReviewed).toBe(does);
});

test("in the bar of a file marked as reviewed, E shows its diff, or hides it again, though it's a collapsed one", () => {
  for (const shown of [true, false]) {
    for (const diff of [{}, { collapsed: "large" as const }]) {
      const folded = { shown, onToggle };

      expect(fileBarKeys(file, 3, undefined, { ...barContext, diff, folded }).onMore).toBe(
        onToggle,
      );
    }
  }
});

test.each([
  ["Show diff", "of a file marked as reviewed that only its bar shows of", {}, { shown: false }],
  ["Hide diff", "of a file marked as reviewed, once it shows", {}, { shown: true }],
  ["Hide diff", "of one whose diff is collapsed", { collapsed: "large" }, { shown: true }],
  ["Show diff", "of a file whose diff is collapsed", { collapsed: "large" }, undefined],
  [undefined, "of a file whose diff shows", {}, undefined],
  [undefined, "of a file whose diff isn't read yet", undefined, undefined],
] as const)("what E does is called %s in the bar %s", (does, _, diff, folded) => {
  expect(shownByMore(diff, folded)).toBe(does);
});

test("a file's diff shows bare once it's read without hunks, or while its view shows only its bar", () => {
  expect(shownBare({ hunks: [] })).toBe(true);
  expect(shownBare({ hunks: [{ oldStart: 1, newStart: 1, lines: [] }] })).toBe(false);
  expect(shownBare([{ hunks: [] }][1])).toBe(false);
  expect(shownBare({ hunks: [{ oldStart: 1, newStart: 1, lines: [] }] }, { shown: false })).toBe(
    true,
  );
  expect(shownBare({ hunks: [{ oldStart: 1, newStart: 1, lines: [] }] }, { shown: true })).toBe(
    false,
  );
});
