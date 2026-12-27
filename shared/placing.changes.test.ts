import { expect, test } from "vitest";

import { lineAt } from "../test/line-at";
import { mergeBase } from "../test/merge-base";
import { nearbyOf } from "./following";
import { placeOf, remembered } from "./placing";
import type { LineChange, Versions } from "./placing";
import type { CommentTarget } from "./review";

const lines = ["a", "b", "c", "d", "e", "f"];

const path = "a.txt";

// The versions of a file whose lines in HEAD and in the worktree those are, and where the branch left
// its base.
function versionsOf(
  head: readonly string[],
  worktree: readonly string[],
  atBase: readonly string[] = [],
): Versions {
  return { head, worktree, mergeBase: { base: mergeBase, lines: atBase } };
}

const unchanged = versionsOf(lines, lines);

// A comment on the worktree's line with the text, or on those from the one with the other.
function on(text: string, from?: string): CommentTarget {
  const last = { path, side: "new", ...lineAt(lines, lines.indexOf(text)) } as const;

  return remembered(
    from === undefined
      ? last
      : { ...last, start: { side: "new", ...lineAt(lines, lines.indexOf(from)) } },
    unchanged,
  );
}

// What a comment's on, each of its lines by its side and number, and how those it was on have changed,
// once its file's versions are those.
function nowOn(comment: CommentTarget, versions: Versions) {
  const { target, change } = placeOf(comment, versions) ?? {};

  return {
    on: [target?.start, target].flatMap((at) => (at === undefined ? [] : [[at.side, at.line]])),
    base: target?.base,
    change,
  };
}

// The version with those lines instead of some, from the first of them, by their texts.
function replaced(first: string, count: number, ...instead: string[]): string[] {
  return lines.toSpliced(lines.indexOf(first), count, ...instead);
}

function was(...texts: string[]): LineChange["was"] {
  return texts.map((text) => ({ text: text.replace("-", ""), isKept: !text.startsWith("-") }));
}

test("a comment whose lines are there is on them, and they haven't changed, wherever they are", () => {
  const now = versionsOf(lines, ["x", ...lines]);

  expect(nowOn(on("c"), unchanged)).toStrictEqual({
    on: [["new", 3]],
    base: undefined,
    change: undefined,
  });
  expect(nowOn(on("c"), now)).toMatchObject({ on: [["new", 4]], change: undefined });
  expect(nowOn(on("c", "b"), now)).toMatchObject({
    on: [
      ["new", 3],
      ["new", 4],
    ],
    change: undefined,
  });
});

test("a comment whose line's changed is on the last of those in its place, and one whose line's removed on the one before it, or the first, with what it said", () => {
  function onceIn(now: string[], comment = on("c")) {
    return nowOn(comment, versionsOf(now, now));
  }

  expect(onceIn(replaced("c", 1, "x", "y"))).toStrictEqual({
    on: [["new", 4]],
    base: undefined,
    change: { how: "changed", isSeveral: false, was: was("-c") },
  });
  expect(onceIn(replaced("c", 1))).toStrictEqual({
    on: [["new", 2]],
    base: undefined,
    change: { how: "removed", isSeveral: false, was: was("-c") },
  });
  expect(onceIn(replaced("a", 1), on("a"))).toMatchObject({ on: [["new", 1]] });
  expect(placeOf(on("c"), versionsOf([], []))).toBeUndefined();
});

test("a comment whose line the worktree no longer has is on HEAD's while that has it, as a diff shows it removed, and else on the merge base's", () => {
  const now = replaced("c", 1, "x");
  const inHead = nowOn(on("c"), versionsOf(["x", ...lines], now, lines));

  expect(inHead).toStrictEqual({
    on: [["old", 4]],
    base: undefined,
    change: { how: "changed", isSeveral: false, was: [] },
  });
  expect(nowOn(on("c"), versionsOf(now, replaced("c", 1), lines))).toStrictEqual({
    on: [["old", 3]],
    base: mergeBase,
    change: { how: "removed", isSeveral: false, was: [] },
  });
  expect(nowOn(on("c"), { head: lines, worktree: null })).toMatchObject({
    on: [["old", 3]],
    change: undefined,
  });
});

test("a comment on a line that's removed hasn't changed as a commit removes it from HEAD, which the branch then does, and has once what's in its place is what's left", () => {
  const removed: CommentTarget = { path, side: "old", ...lineAt(lines, 2) };
  const now = replaced("c", 1, "x");

  expect(nowOn(removed, versionsOf(now, now, lines))).toStrictEqual({
    on: [["old", 3]],
    base: mergeBase,
    change: undefined,
  });
  expect(nowOn(removed, versionsOf(now, now, now))).toStrictEqual({
    on: [["old", 3]],
    base: undefined,
    change: { how: "changed", isSeveral: false, was: was("-c") },
  });
});

test.each([
  ["the last changed", replaced("d", 1, "x"), [2, 4], "changed", was("b", "c", "-d")],
  ["the first changed", replaced("b", 1, "x", "y"), [2, 5], "changed", was("-b", "c", "d")],
  ["one among them changed", replaced("c", 1, "x"), [2, 4], "changed", was("b", "-c", "d")],
  ["all of them changed", replaced("b", 3, "x", "y"), [2, 3], "changed", was("-b", "-c", "-d")],
  ["the last removed", replaced("c", 2), [2], "changed", was("b", "-c", "-d")],
  ["the first removed", replaced("b", 2), [2], "changed", was("-b", "-c", "d")],
  ["all of them removed", replaced("b", 3), [1], "removed", was("-b", "-c", "-d")],
])("a comment on several lines with %s", (_, now, numbers, how, then) => {
  expect(nowOn(on("d", "b"), versionsOf(now, now))).toStrictEqual({
    on: numbers.map((number) => ["new", number]),
    base: undefined,
    change: { how, isSeveral: true, was: then },
  });
});

test("a comment on several lines has as many of the last of them with it as are kept, and none that isn't one of them", () => {
  const now = versionsOf([], replaced("f", 1));

  expect(nowOn(on("f", "a"), now).change?.was).toStrictEqual(was("c", "d", "e", "-f"));
  expect(nowOn(on("f", "e"), now).change?.was).toStrictEqual(was("e", "-f"));

  const fromHead = { ...on("f"), start: { side: "old", ...lineAt(lines, 0) } } as const;

  expect(nowOn(fromHead, versionsOf(["a"], replaced("f", 1))).change?.was).toStrictEqual(was("-f"));
});

test("a comment on several lines whose first is only in HEAD is from it there, as a diff shows it removed, while its last is in the worktree", () => {
  expect(nowOn(on("d", "b"), versionsOf(lines, replaced("b", 1, "x"), lines))).toStrictEqual({
    on: [
      ["old", 2],
      ["new", 4],
    ],
    base: undefined,
    change: { how: "changed", isSeveral: true, was: was("-b", "c", "d") },
  });
});

test("a comment on several lines has changed once its first has, though the lines kept with it are as they were", () => {
  expect(nowOn(on("f", "a"), versionsOf(lines, replaced("a", 1)))).toStrictEqual({
    on: [
      ["old", 1],
      ["new", 5],
    ],
    base: undefined,
    change: { how: "changed", isSeveral: true, was: was("c", "d", "e", "f") },
  });
});

test("a comment on several lines whose last is only in HEAD is on both there, on what's in its first's place where neither has that, or where only the worktree has it, on what's in its last's there", () => {
  const now = replaced("d", 1, "x");

  expect(nowOn(on("d", "b"), versionsOf(lines, now))).toStrictEqual({
    on: [
      ["old", 2],
      ["old", 4],
    ],
    base: undefined,
    change: { how: "changed", isSeveral: true, was: [] },
  });
  expect(nowOn(on("d", "b"), versionsOf(replaced("b", 1, "y"), replaced("b", 3)))).toMatchObject({
    on: [
      ["old", 2],
      ["old", 4],
    ],
    change: { how: "removed", was: [] },
  });
  expect(nowOn(on("d", "b"), versionsOf(replaced("b", 1), now))).toStrictEqual({
    on: [
      ["new", 2],
      ["new", 4],
    ],
    base: undefined,
    change: { how: "changed", isSeveral: true, was: was("b", "c", "-d") },
  });
  expect(nowOn(on("d", "c"), versionsOf(replaced("c", 1, "C"), replaced("d", 1)))).toMatchObject({
    on: [["new", 3]],
    change: { how: "changed", was: was("c", "-d") },
  });
});

test("a comment from a line of HEAD to one of the worktree is on the last, removed, once they've changed places", () => {
  const comment: CommentTarget = {
    path,
    side: "new",
    ...lineAt(["a", "x", "c"], 1),
    start: { side: "old", ...lineAt(["a", "b", "c"], 1) },
  };

  expect(nowOn(comment, versionsOf(["a", "x", "c"], ["a", "b", "c"]))).toMatchObject({
    on: [["old", 2]],
    change: { how: "changed" },
  });
});

test("a comment from a line of the worktree to one of HEAD is on them while they're there, and once only the merge base has its last, on both in that", () => {
  const comment = {
    path,
    side: "old",
    ...lineAt(lines, 3),
    start: { side: "new", ...lineAt(lines, 1) },
  } as const;

  expect(placeOf(comment, unchanged)).toStrictEqual({ target: comment, change: undefined });
  expect(nowOn(comment, versionsOf(replaced("d", 1), lines, lines))).toMatchObject({
    on: [
      ["old", 2],
      ["old", 4],
    ],
    base: mergeBase,
  });
});

test("a comment from a removed line to an added one hasn't changed as a commit makes them the branch's, and has once its first's in no version", () => {
  const comment: CommentTarget = {
    path,
    side: "new",
    ...lineAt(["a", "x", "c"], 1),
    start: { side: "old", ...lineAt(["a", "b", "c"], 1) },
  };

  const now = ["a", "x", "c"];

  expect(nowOn(comment, versionsOf(now, now, ["a", "b", "c"]))).toStrictEqual({
    on: [
      ["old", 2],
      ["new", 2],
    ],
    base: undefined,
    change: undefined,
  });
  expect(nowOn(comment, versionsOf(now, now, now))).toStrictEqual({
    on: [["new", 2]],
    base: undefined,
    change: { how: "changed", isSeveral: true, was: was("x") },
  });
});

test("what tells more of the lines around a comment's lines is kept with it once their versions are read, for each of them that's there, once", () => {
  const last = { path, side: "new", ...lineAt(lines, 2) } as const;
  const comment = { ...last, start: { side: "old", ...lineAt(lines, 1) } } as const;
  const head = ["x", ...lines];
  const worktree = ["y", "y", ...lines];

  const more = remembered(comment, versionsOf(head, worktree));

  expect(more).toStrictEqual({
    ...comment,
    line: 5,
    anchor: { ...comment.anchor, nearby: nearbyOf(worktree, 4) },
    start: {
      ...comment.start,
      line: 3,
      anchor: { ...comment.start.anchor, nearby: nearbyOf(head, 2) },
    },
  });
  expect(remembered(more, unchanged)).toBe(more);
  expect(remembered(last, { head: lines, worktree: undefined })).toBe(last);
  expect(remembered(last, versionsOf(lines, ["a"]))).toBe(last);
  expect(remembered({ path, side: "new", line: 1 }, unchanged)).toStrictEqual({
    path,
    side: "new",
    line: 1,
  });
});

test("what tells more of the lines around the first of a comment's lines is kept with it though its last's version isn't read", () => {
  const last = { path, side: "new", ...lineAt(lines, 2) } as const;
  const start = { side: "old", ...lineAt(lines, 1) } as const;

  expect(remembered({ ...last, start }, { head: lines, worktree: undefined })).toStrictEqual({
    ...last,
    start: { ...start, anchor: { ...start.anchor, nearby: nearbyOf(lines, 1) } },
  });
});
