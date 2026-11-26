import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { fileGroups, worktreeGroups } from "./groups";
import { viewOf } from "./views";
import type { View } from "./views";

const group = fc.constantFrom(...fileGroups);
const worktreeGroup = fc.constantFrom(...worktreeGroups);
const paths = fc.uniqueArray(filePath, { minLength: 2, maxLength: 4 });
const filters = fc.string({ unit: "binary" });

// Whether the two list the same paths, in the same order.
function sameList(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((path, index) => path === other[index]);
}

// What tells a view of a group's files apart from others.
function keyOf(view: View): string | undefined {
  return "key" in view ? view.key : undefined;
}

test("an open file shows its own diff, whatever the filter", () => {
  fc.assert(
    fc.property(group, filePath, filters, (name, path, filter) => {
      expect(viewOf({ group: name, path }, filter)).toStrictEqual({
        kind: "file",
        file: { group: name, path },
      });
    }),
  );
});

test("an open group of the worktree's shows the files it lists under the filter", () => {
  fc.assert(
    fc.property(worktreeGroup, filters, (name, filter) => {
      expect(viewOf({ group: name }, filter)).toStrictEqual({
        kind: "group",
        group: name,
        paths: undefined,
        filter,
        key: name,
      });
    }),
  );
});

test("files selected in one of the worktree's groups show whatever the filter", () => {
  fc.assert(
    fc.property(worktreeGroup, paths, filters, (name, selected, filter) => {
      expect(viewOf({ group: name, paths: selected }, filter)).toMatchObject({
        kind: "group",
        group: name,
        paths: selected,
        filter: "",
      });
    }),
  );
});

test("a view of files selected is told apart from those of other files and other groups", () => {
  fc.assert(
    fc.property(worktreeGroup, worktreeGroup, paths, paths, (one, other, selected, others) => {
      const key = keyOf(viewOf({ group: one, paths: selected }, ""));

      expect(keyOf(viewOf({ group: one, paths: [...selected] }, "x"))).toBe(key);
      expect(keyOf(viewOf({ group: one }, ""))).not.toBe(key);
      expect(keyOf(viewOf({ group: other, paths: selected }, "")) === key).toBe(one === other);
      expect(keyOf(viewOf({ group: one, paths: others }, "")) === key).toBe(
        sameList(selected, others),
      );
    }),
  );
});

test("the committed files show all the sidebar lists, or those selected", () => {
  expect(viewOf({ group: "committed" }, "filter")).toStrictEqual({
    kind: "committed",
    selected: undefined,
  });
  expect(viewOf({ group: "committed", paths: ["a", "b"] }, "filter")).toStrictEqual({
    kind: "committed",
    selected: ["a", "b"],
  });
});
