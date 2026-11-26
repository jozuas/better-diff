import { expect, test } from "vitest";

import {
  fileActions,
  groupActions,
  hunkActions,
  lineActions,
  modeActions,
  rowActions,
} from "./actions";

test("offers nothing on a committed file, in its row, selected or not, its group's heading, its hunks, its lines or its mode change", () => {
  const file = { group: "committed", path: "a" } as const;

  expect(rowActions({ group: "committed", paths: ["a", "b"] }, file)).toStrictEqual({
    actions: [],
    target: { group: "committed", paths: ["a", "b"], selected: true },
    row: 'selected:committed:["a","b"]:a',
  });
  expect(rowActions(undefined, file).actions).toStrictEqual([]);
  expect(rowActions(undefined, file, "submodule").actions).toStrictEqual([]);
  expect([
    fileActions.committed,
    groupActions.committed,
    hunkActions.committed,
    lineActions.committed,
    modeActions.committed,
  ]).toStrictEqual([[], [], [], [], []]);
});
