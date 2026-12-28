import { expect, test } from "vitest";

import { recorded, shown } from "../test/keyboard-focus";
import { fileBar } from "./focus";
import type { CommentKey } from "./focus-into";
import type { OpenFile } from "./groups";

const file: OpenFile = { group: "committed", path: "a" };
const other: OpenFile = { group: "committed", path: "b" };

// A panel's keyboard focus, with what adds a comment a diff shows, by its name, recording what's done to
// it with what else is.
function commented() {
  const { focus, ...rest } = recorded();
  const { done, named } = rest;

  return {
    ...rest,
    focus,
    add: (key: CommentKey) =>
      focus.addComment(key, {
        ...named(`focus ${String(key)}`),
        show: () => {
          done.push(`show ${String(key)}`);
        },
      }),
  };
}

test("a view that shows the file shows a comment it's asked to at once, leaving focus where it is, and only once, though the diff's rendered again", () => {
  const { done, focus, add } = commented();

  focus.shown(file, "commits");

  const remove = add("thread:1");

  focus.showComment("thread:1", { ...file, shows: "commits" });

  expect(done).toStrictEqual(["show thread:1"]);

  remove();
  add("thread:1");
  focus.shown(file, "commits");

  expect(done).toStrictEqual(["show thread:1"]);
});

test("a view shows a comment it's asked to once its file's diff does, and only once", () => {
  const { done, focus, add } = commented();

  focus.shown(other, "commits");
  add("thread:1");
  focus.showComment("thread:1", file);

  expect(done).toStrictEqual([]);

  const leave = focus.shown(file, "commits");

  expect(done).toStrictEqual(["show thread:1"]);

  leave();
  focus.shown(file, "commits");
  add("thread:1");

  expect(done).toStrictEqual(["show thread:1"]);
});

test("a comment a view's asked to show shows as the diff adds it, whichever others it adds, and only the last asked for does", () => {
  const { done, focus, add } = commented();

  focus.showComment("thread:1", file);
  focus.showComment("thread:2", file);
  focus.shown(file, "commits");
  add("thread:1");
  add("thread:2");
  add("thread:2");

  expect(done).toStrictEqual(["show thread:2"]);
});

test("a comment that's being edited where it shows is left as it is when a view's asked to show it", () => {
  const { done, focus, named } = recorded();

  focus.shown(file, "commits");
  focus.addComment(1, named("editor"));
  focus.showComment(1, file);
  focus.showComment(2, file);
  focus.addComment(2, named("another"));

  expect(done).toStrictEqual([]);
});

test("a view no longer shows a comment it was asked to once that's given up, which another asked for since isn't", () => {
  const { done, focus, add } = commented();

  const giveUp = focus.showComment("thread:1", file);

  giveUp();
  add("thread:1");

  expect(done).toStrictEqual([]);

  focus.showComment("thread:2", file);
  giveUp();
  add("thread:2");

  expect(done).toStrictEqual(["show thread:2"]);
});

test("focus moves to a comment its diff shows already by the time the view does, rather than to its hunk", () => {
  const { done, focus, stop, add } = commented();

  focus.shown(other, "commits");
  add("thread:1");
  focus.toComment("thread:1", file, () => {}, true);
  focus.addStop(stop([0, fileBar], "a", "committed"));
  focus.shown(file, "commits");
  focus.shown(file, "commits");

  expect(done).toStrictEqual(["focus thread:1"]);
});

test("the view of all the commits scrolls to its top as it's asked to, where that's the one that shows, and shows no comment asked for before", () => {
  const { done, focus, add, stop } = commented();
  const all = { group: "committed", shows: "commits" } as const;

  function toTop(): boolean {
    done.push("top");

    return true;
  }

  focus.showTop(all);
  focus.shown(file, "commits", toTop);
  focus.showTop(all);
  focus.shown({ group: "committed" }, { group: "commits", hash: "a1b2c3d" }, toTop);
  focus.showTop(all);

  expect(done).toStrictEqual([]);

  focus.showComment("thread:1", file);
  focus.toComment("thread:2", file, () => {});
  focus.shown({ group: "committed" }, "commits", toTop);
  focus.showTop(all);
  add("thread:1");
  add("thread:2");
  focus.addStop(stop([0, fileBar], "a", "committed"));
  focus.shown(file, "commits");

  expect(done).toStrictEqual(["top"]);
});

test("a view that can't be scrolled to its top is asked for it to no effect", () => {
  const { done, focus, stop } = commented();

  focus.addStop(stop([0, 0]));
  focus.shown({ group: "modified" }, "uncommitted");
  focus.showTop({ group: "modified", shows: "uncommitted" });
  focus.toGroup("modified");

  expect(done).toStrictEqual(shown([0, 0]));
});
