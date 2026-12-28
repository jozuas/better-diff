import * as fc from "fast-check";
import { expect, test } from "vitest";

import { crossing, places, recorded, shown } from "../test/keyboard-focus";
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

  expect(done).toStrictEqual(shown([0, 1]));
});

test("→ on the pull request's bar moves focus to the first part of its overview, whichever bars are under it, at once while the view shows all the branch's commits, or else once it does, and only once", () => {
  fc.assert(
    fc.property(places, fc.integer({ min: 1, max: 4 }), (added, parts) => {
      const open = recorded();
      const opening = recorded();

      for (const { add, addOver } of [open, opening]) {
        add(...added);
        addOver(parts);
      }

      open.focus.shown({ group: "committed" }, "commits");
      open.focus.toOverview();
      opening.focus.toOverview();

      const before = [...opening.done];

      opening.focus.shown({ group: "committed" }, "commits");
      opening.focus.shown({ group: "committed" }, "commits");

      expect(open.done).toStrictEqual(shown([overDiffs, 0]));
      expect([before, opening.done]).toStrictEqual([[], shown([overDiffs, 0])]);
    }),
  );
});

test("→ on the pull request's bar waits for the view of all the branch's commits while another shows: of a file of theirs, of a commit's files, or of the uncommitted changes", () => {
  const { done, focus, add, addOver } = recorded();

  add([0, fileBar], [0, 0]);
  addOver(1);

  for (const [view, shows] of [
    [{ group: "committed", path: "0" }, "commits"],
    [{ group: "committed" }, { group: "commits", hash: "a" }],
    [{ group: "modified" }, "uncommitted"],
  ] as const) {
    focus.shown(view, shows);
    focus.toOverview();
    focus.shown(view, shows);
  }

  expect(done).toStrictEqual([]);

  focus.shown({ group: "committed" }, "commits");

  expect(done).toStrictEqual(shown([overDiffs, 0]));
});

test("→ on the pull request's bar waits for the overview while the view has none yet, as where another head's commits show still", () => {
  const { done, focus, add, addOver } = recorded();

  add([0, fileBar], [0, 0]);
  focus.shown({ group: "committed" }, "commits");
  focus.toOverview();
  focus.shown({ group: "committed" }, "commits");

  expect(done).toStrictEqual([]);

  addOver(2);
  focus.shown({ group: "committed" }, "commits");
  focus.shown({ group: "committed" }, "commits");

  expect(done).toStrictEqual(shown([overDiffs, 0]));
});

test("a commit's diffs that take the place of what keys were pressed in show from their top, with focus on their first hunk, or where that has no room there, from the hunk's start", () => {
  const { done, focus, add, addOver } = recorded();
  const one = { group: "commits", hash: "a1b2c3d" } as const;
  const other = { group: "commits", hash: "f6e7d8c" } as const;

  function toTop(fits: boolean): () => boolean {
    return () => {
      done.push("top");

      return fits;
    };
  }

  addOver(1);
  add([0, fileBar], [0, 0]);
  focus.toGroup("committed", one, true);
  focus.shown({ group: "committed" }, one, toTop(true));

  expect(done).toStrictEqual(["focus 0,0", "top"]);

  focus.toGroup("committed", other, true);
  focus.shown({ group: "committed" }, other, toTop(false));

  expect(done.slice(2)).toStrictEqual(["focus 0,0", "top", "show 0,0"]);

  focus.toGroup("committed", other);

  expect(done.slice(5)).toStrictEqual(shown([0, 0]));
});

test("focus no longer moves to the overview once the pointer's pressed before that shows, and stays on the pull request's bar until then", () => {
  const { done, focus, addOver } = recorded();

  addOver(1);
  focus.toOverview();

  expect(focus.waiting()).toBe(false);

  focus.abandon();
  focus.shown({ group: "committed" }, "commits");

  expect(done).toStrictEqual([]);
});
