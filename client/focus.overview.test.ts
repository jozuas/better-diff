import { expect, test } from "vitest";

import { crossing, recorded, shown } from "../test/keyboard-focus";
import { fileBar } from "./focus";
import { overDiffs } from "./focus-stops";

test("↑ from the first file's bar moves focus through the parts of what's over the diffs, from the last, and ↓ back through them", () => {
  const { done, focus, add, addOver } = recorded();

  add([0, 0], [0, fileBar]);
  addOver(2);
  focus.toBarBy([0, fileBar], -1);
  focus.toBarBy([overDiffs, 1], -1);
  focus.toBarBy([overDiffs, 0], -1);

  expect(done.splice(0)).toStrictEqual([...shown([overDiffs, 1]), ...shown([overDiffs, 0])]);

  focus.toBarBy([overDiffs, 0], 1);
  focus.toBarBy([overDiffs, 1], 1);

  expect(done).toStrictEqual([...shown([overDiffs, 1]), ...shown([0, fileBar])]);
});

test("with Alt, ↓ from what's over the diffs moves focus to the first file's bar, and ↑ nowhere", () => {
  const { done, focus, add, addOver } = recorded();

  add([0, 0], [0, fileBar], [1, fileBar]);
  addOver(2);
  focus.toFileBy([overDiffs, 0], 1);
  focus.toFileBy([overDiffs, 1], -1);

  expect(done).toStrictEqual(shown([0, fileBar]));
});

test("↑ from the first part of what's over the diffs opens no file, as it's of none", () => {
  const { done, focus, add, addOver } = recorded();

  crossing(focus, done);
  add([0, fileBar]);
  addOver(1);
  focus.toBarBy([overDiffs, 0], -1);

  expect(done).toStrictEqual([]);
});

test("→ on a group's heading moves focus past what's over its diffs to its first file's first hunk, and to that only where the group has no files", () => {
  const { done, focus, add, addOver } = recorded();

  addOver(2);
  focus.shown({ group: "committed" }, "commits");
  focus.toGroup("committed");

  expect(done.splice(0)).toStrictEqual(shown([overDiffs, 0]));

  add([1, 0], [0, fileBar], [0, 0]);
  focus.toGroup("committed");

  expect(done).toStrictEqual(shown([0, 0]));
});

test("a selection of lines moves on past no hunk to what's over the diffs", () => {
  const { done, focus, add, addOver } = recorded();

  addOver(1);
  add([0, 0], [0, 1]);
  focus.toLinesBy([0, 0], -1);

  expect(done).toStrictEqual([]);
});

test("once an action's done, focus moves on to no part of what's over the diffs", () => {
  const { done, focus, add, addOver } = recorded();

  addOver(2);

  const [remove] = add([0, 0]);

  add([0, 1]);
  focus.hold([0, 0]);
  remove?.();
  focus.settle(false, true);

  expect(done).toStrictEqual(["focus 0,1"]);
});
