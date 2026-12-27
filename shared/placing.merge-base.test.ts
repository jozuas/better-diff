import * as fc from "fast-check";
import { expect, test } from "vitest";

import { lineAt } from "../test/line-at";
import { mergeBase } from "../test/merge-base";
import { isRead, placedIn, placeOf } from "./placing";
import type { Versions } from "./placing";
import type { CommentTarget } from "./review";

const lines = ["a", "b", "c", "d"];

const path = "a.txt";

// A comment on the merge base's line with "b", and one on the worktree's line with "c", from the
// merge base's with "a".
const onBase = { path, side: "old", ...lineAt(lines, 1), base: mergeBase } as const;

const fromBase = {
  path,
  side: "new",
  ...lineAt(lines, 2),
  start: { side: "old", ...lineAt(lines, 0), base: mergeBase },
} as const;

// The versions of a file whose lines are HEAD's and the worktree's, and the lines where the branch
// left its base, as it does now.
function versionsFrom(now: readonly string[], base = mergeBase): Versions {
  return { head: lines, worktree: lines, mergeBase: { base, lines: now } };
}

test("a comment on a line of the merge base follows it as the branch leaves the same base elsewhere, whatever HEAD has, and is on what's in its place once that hasn't it", () => {
  const moved = { ...mergeBase, commit: "bbbb2222" };

  expect(placedIn(onBase, versionsFrom(lines))).toBe(onBase);
  expect(placedIn(onBase, versionsFrom(["z", ...lines], moved))).toStrictEqual({
    ...onBase,
    line: 3,
  });
  expect(placedIn(onBase, versionsFrom(["a", "x", "y", "c", "d"], moved))).toStrictEqual({
    ...onBase,
    line: 3,
  });
  expect(placedIn(fromBase, versionsFrom(["z", "z", ...lines], moved))).toStrictEqual({
    ...fromBase,
    start: { ...fromBase.start, line: 3 },
  });
  expect(placedIn(fromBase, versionsFrom([], moved))).toStrictEqual({
    ...fromBase,
    start: { side: "new", line: 1, anchor: fromBase.start.anchor },
  });
});

test("a comment on a line of the merge base stays on it while the branch leaves another base there, and is on none once it leaves that elsewhere", () => {
  const other = { ...mergeBase, ref: "refs/heads/next" };

  expect(placedIn(onBase, versionsFrom(lines, other))).toBe(onBase);

  const elsewhere = versionsFrom(lines, { ...other, commit: "bbbb2222" });

  expect(placedIn(onBase, elsewhere)).toBeUndefined();
  expect(isRead(onBase, elsewhere)).toBe(true);
});

test("where a comment's line is now is known once the versions its lines are in are read, whichever the others are", () => {
  const onWorktree = { path, side: "new", ...lineAt(lines, 2) } as const;
  const withoutBase: Versions = { head: lines, worktree: lines };
  const onlyBase: Versions = { ...versionsFrom(lines), head: undefined, worktree: undefined };

  const known = [withoutBase, onlyBase, { ...withoutBase, mergeBase: null }].map((versions) => [
    isRead(onWorktree, versions),
    isRead(onBase, versions),
    isRead(fromBase, versions),
  ]);

  expect(known).toStrictEqual([
    [true, false, false],
    [false, true, false],
    [true, true, true],
  ]);
  expect(placedIn(onBase, onlyBase)).toBe(onBase);
  expect(placedIn(onBase, withoutBase)).toBeUndefined();
  expect(placedIn(onBase, { ...withoutBase, mergeBase: null })).toBeUndefined();
});

// A version's lines, few of them and of few texts, so that a line's often in several versions.
const fewLines = fc.array(fc.constantFrom("a", "b", "c"), { minLength: 1, maxLength: 6 });

type On = Omit<CommentTarget, "path" | "start">;

// A comment's line, of HEAD or the worktree, as either had it when the comment was made.
const onEither = fc
  .tuple(fewLines, fc.nat(), fc.constantFrom<On["side"]>("old", "new"))
  .map(([made, at, side]): On => {
    const { line, anchor } = lineAt(made, at % made.length);

    return { side, line, anchor };
  });

// A comment on the line, or on those from the first to it.
function commentOn(last: On, start: On | undefined): CommentTarget {
  return start === undefined ? { path, ...last } : { path, ...last, start };
}

const comments = fc
  .tuple(onEither, fc.option(onEither, { nil: undefined }))
  .map(([last, start]) => commentOn(last, start));

test("a comment on lines HEAD and the worktree have is on them whatever the merge base has", () => {
  fc.assert(
    fc.property(comments, fewLines, fewLines, fewLines, (comment, head, worktree, atBase) => {
      const versions = { head, worktree };
      const withBase = { ...versions, mergeBase: { base: mergeBase, lines: atBase } };
      const placed = placeOf(comment, versions);

      fc.pre(placed?.change === undefined);

      expect(placeOf(comment, withBase)).toStrictEqual(placed);
      expect(isRead(comment, versions)).toBe(true);
    }),
  );
});
