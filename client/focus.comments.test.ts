import { expect, test } from "vitest";

import { recorded, shown } from "../test/keyboard-focus";
import { fileBar } from "./focus";
import type { OpenFile } from "./groups";

const file: OpenFile = { group: "modified", path: "a" };

// A panel's keyboard focus, with what opens the comment's file recorded with what's done.
function commented() {
  const { done, focus, stop, named } = recorded();

  return {
    done,
    focus,
    stop,
    named,
    open: () => {
      done.push("open");
    },
  };
}

test("keys move focus to a comment a diff shows at once, opening nothing", () => {
  const { done, focus, named, open } = commented();

  focus.addComment(1, named("first"));
  focus.addComment(2, named("second"));
  focus.toComment(2, file, open);
  focus.toComment(1, { group: "committed", path: "a", shows: "commits" }, open);

  expect(done).toStrictEqual(["second", "first"]);
  expect(focus.waiting()).toBe(false);
});

test("keys show the diff of a comment's file where the view shows only its bar, and move focus to the comment once that shows it, opening nothing", () => {
  const { done, focus, stop, named, open } = commented();
  const group = { group: "modified" } as const;

  function unfold(): void {
    done.push("unfold");
  }

  focus.shown(group, "uncommitted");
  focus.addStop({ ...stop([0, fileBar], "b"), unfold });
  focus.addStop({ ...stop([1, fileBar], "a"), unfold });
  focus.toComment(1, file, open);

  expect(done).toStrictEqual(["unfold", ...shown([1, fileBar])]);
  expect(focus.waiting()).toBe(false);

  focus.addComment(1, named("comment"));

  expect(done.slice(3)).toStrictEqual(["comment"]);

  focus.toComment(2, { ...file, shows: "commits" }, open);
  focus.toComment(2, file, open, true);

  expect(done.slice(4)).toStrictEqual(["open", "open"]);
});

test("keys open the file of a comment no diff shows, and move focus to the comment once its diff shows it, and only then, waiting until it does", () => {
  const { done, focus, stop, named, open } = commented();

  focus.shown({ group: "modified", path: "b" }, "uncommitted");
  focus.toComment(2, file, open);

  expect(focus.waiting()).toBe(true);

  focus.addStop(stop([0, fileBar], "a"));
  focus.addStop(stop([0, 0], "a"));
  focus.addComment(1, named("first"));

  expect(done).toStrictEqual(["open"]);

  focus.addComment(2, named("second"));

  expect(focus.waiting()).toBe(false);

  focus.shown(file, "uncommitted");
  focus.addComment(2, named("second"));

  expect(done).toStrictEqual(["open", "second"]);
});

test("a committed file keys open for what's selected in Commits is waited for as that lists it, wherever else it shows, and one that shows as that lists it isn't opened again", () => {
  const { done, focus, stop, named, open } = commented();
  const committed = { group: "committed", path: "a" } as const;
  const commit = { group: "commits", hash: "a1b2c3d" } as const;

  focus.addStop({ ...stop([0, 0], "a"), file: committed });
  focus.shown(committed, commit);
  focus.toComment("thread:t1", { ...committed, shows: "commits" }, open);

  expect(done).toStrictEqual(["open"]);

  focus.shown(committed, commit);

  expect(done).toStrictEqual(["open"]);

  focus.shown(committed, "commits");

  expect(done).toStrictEqual(["open", ...shown([0, 0])]);

  focus.addComment("thread:t1", named("thread"));
  done.length = 0;
  focus.toComment("thread:t2", { ...committed, shows: "commits" }, open);
  focus.toComment("thread:t2", committed, open);

  expect(done).not.toContain("open");
});

test("where the diff keys open shows without the comment, focus moves to its first hunk, and to the comment once the diff shows it", () => {
  const { done, focus, stop, named, open } = commented();

  focus.toComment(1, file, open);
  focus.shown({ group: "staged", path: "a" }, "uncommitted");

  expect(done).toStrictEqual(["open"]);

  focus.addStop(stop([0, fileBar], "a"));
  focus.addStop(stop([0, 0], "a"));
  focus.shown(file, "uncommitted");

  expect(done).toStrictEqual(["open", ...shown([0, 0])]);
  expect(focus.waiting()).toBe(false);

  focus.shown(file, "uncommitted");
  focus.addComment(1, named("comment"));

  expect(done).toStrictEqual(["open", ...shown([0, 0]), "comment"]);
});

test("in the diff of a comment's file that shows without it, as a collapsed one does, keys move focus to its bar until it shows the comment, opening nothing", () => {
  const { done, focus, stop, named, open } = commented();

  focus.addStop(stop([0, fileBar], "a"));
  focus.shown(file, "uncommitted");
  focus.toComment(1, file, open);

  expect(done).toStrictEqual(shown([0, fileBar]));

  focus.addComment(1, named("comment"));

  expect(done).toStrictEqual([...shown([0, fileBar]), "comment"]);
});

test("a comment focus is to move to no longer takes it once keys or the pointer move it elsewhere", () => {
  const { done, focus, named, open } = commented();

  focus.addRow(file, named("row"));
  focus.toComment(1, file, open);
  focus.toRow(file);
  focus.addComment(1, named("comment"));
  focus.toComment(2, file, open);
  focus.abandon();
  focus.addComment(2, named("second"));

  expect(done).toStrictEqual(["open", "row", "open"]);
});

test("keys that move focus to a comment give up moving it to one they opened the diff of before", () => {
  const { done, focus, named, open } = commented();

  focus.addComment(1, named("first"));
  focus.toComment(2, file, open);
  focus.toComment(1, file, open);
  focus.addComment(2, named("second"));

  expect(done).toStrictEqual(["open", "first"]);
});

test("once an edit of a comment ends, focus moves back to the comment, in place of where it's edited, once it shows again", () => {
  const { done, focus, named, open } = commented();
  const removeEditor = focus.addComment(1, named("editor"));

  focus.toComment(1, file, open);
  focus.backToComment(1);

  expect(done).toStrictEqual(["editor"]);
  expect(focus.waiting()).toBe(false);

  focus.addComment(1, named("comment"));
  removeEditor();
  focus.toComment(1, file, open);

  expect(done).toStrictEqual(["editor", "comment", "comment"]);
});

test("focus goes back to a comment once it's written where it is, rather than scrolling to show it as keys that move to it do", () => {
  const { done, focus, named, open } = commented();

  const comment = {
    ...named("shown"),
    back: () => {
      done.push("back");
    },
  };

  focus.backToComment(1);
  focus.addComment(1, comment);
  focus.stayOnComment(1);

  expect(done).toStrictEqual(["back", "back"]);

  focus.toComment(1, file, open);
  focus.toComment(2, file, open);
  focus.addComment(2, comment);

  expect(done.slice(2)).toStrictEqual(["shown", "open", "shown"]);
});

test("focus stays on a comment another place in the diff shows, at once, or else once one does", () => {
  const { done, focus, named } = commented();
  const removeFirst = focus.addComment(1, named("first"));

  focus.backToComment(2);

  expect(focus.stayOnComment(1)).toBe(true);
  expect(done).toStrictEqual(["first"]);

  focus.addComment(2, named("other"));
  removeFirst();

  expect(focus.stayOnComment(1)).toBe(false);

  focus.addComment(1, named("second"));

  expect(done).toStrictEqual(["first", "second"]);
});

test("focus waits for what's being written until it shows, or focus moves elsewhere, and for nothing else meanwhile", () => {
  const { focus, named, open } = commented();

  expect(focus.isAwaited("draft")).toBe(false);

  focus.stayOnComment("draft");

  expect([focus.isAwaited("draft"), focus.isAwaited(1)]).toStrictEqual([true, false]);

  focus.addComment("draft", named("draft"));

  expect(focus.isAwaited("draft")).toBe(false);

  focus.backToComment("draft");
  focus.abandon();

  expect(focus.isAwaited("draft")).toBe(false);

  focus.toFile(file, open);

  expect(focus.isAwaited("draft")).toBe(false);
});

test("a comment no longer shown takes focus no more, and its file is opened to show it", () => {
  const { done, focus, named, open } = commented();

  focus.addComment(1, named("comment"))();
  focus.toComment(1, file, open);

  expect(done).toStrictEqual(["open"]);
});

test("the review shows a comment in the view of its file alone, opening it though another view shows the comment, and moves focus to it once that does", () => {
  const { done, focus, named, open } = commented();

  focus.shown({ group: "modified" }, "uncommitted");
  focus.addComment(1, named("in the group"));
  focus.toComment(1, file, open, true);

  expect(done).toStrictEqual(["open"]);

  focus.addComment(1, named("alone"));

  expect(done).toStrictEqual(["open", "alone"]);
});

test("the review shows a comment at once where the view of its file alone already does", () => {
  const { done, focus, named, open } = commented();

  focus.shown(file, "uncommitted");
  focus.addComment(1, named("comment"));
  focus.toComment(1, file, open, true);

  expect(done).toStrictEqual(["comment"]);
});

test("a comment, a thread and a reply of the same ID each take focus as themselves", () => {
  const { done, focus, named, open } = commented();

  focus.addComment(1, named("comment"));
  focus.addComment("thread:1", named("thread"));
  focus.toComment("thread:1", file, open);
  focus.toComment("reply:1", file, open);
  focus.addComment("reply:2", named("another reply"));
  focus.addComment("reply:1", named("reply"));
  focus.toComment(1, file, open);

  expect(done).toStrictEqual(["thread", "open", "reply", "comment"]);
});

test("keys open the file of a comment the view shows, where it's to show something else selected in Commits, and otherwise move focus to it at once", () => {
  const { done, focus, named, open } = commented();
  const committed = { group: "committed", path: "a" } as const;

  focus.shown({ group: "committed" }, "commits");
  focus.addComment("thread:t1", named("thread"));
  focus.toComment("thread:t1", { ...committed, shows: "sinceReview" }, open);

  expect(done).toStrictEqual(["open"]);

  focus.toComment("thread:t1", { ...committed, shows: "commits" }, open);
  focus.toComment("thread:t1", file, open);

  expect(done).toStrictEqual(["open", "thread", "thread"]);
});
