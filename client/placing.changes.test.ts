import { expect, test } from "vitest";

import type { Versions } from "../shared/placing";
import { lineAt } from "../test/line-at";
import type { Editing, ReviewComment } from "./comments";
import { changesOf, placedComment, rememberedIn } from "./placing";

const lines = ["a", "\tb é", "c", "d"];

const path = "a.txt";

// The same as the versions have them, without whitespace.
const squeezed = ["a", "bé", "c", "d"];

const unchanged: Versions = { head: squeezed, worktree: squeezed };

// The versions once the second line's another, in HEAD too.
const changed: Versions = { head: ["a", "x", "c", "d"], worktree: ["a", "x", "c", "d"] };

const onB: ReviewComment = { path, side: "new", ...lineAt(lines, 1), id: 1, body: "Why?" };
const onD: ReviewComment = { path, side: "new", ...lineAt(lines, 3), id: 2, body: "" };

const writing: Editing = { target: onB, id: undefined, where: "line" };

const change = { how: "changed", isSeveral: false, was: [{ text: "\tb é", isKept: false }] };

test("how lines have changed is told of each comment pending whose have, and of the one being written, in its own file", () => {
  const versions = new Map([[path, changed]]);

  expect(changesOf([onB, onD], writing, versions)).toStrictEqual({
    pending: new Map([[1, change]]),
    written: change,
  });
  expect(changesOf([{ ...onB, path: "b.txt" }], undefined, versions)).toStrictEqual({
    pending: new Map(),
    written: undefined,
  });
  expect(changesOf([onB], { ...writing, target: onD }, versions).written).toBeUndefined();
});

test("a comment pending is on the line in the place of its own, still that comment, and on none once its file's gone", () => {
  const moved: Versions = { head: ["0", ...squeezed], worktree: ["0", ...squeezed] };

  expect(placedComment(onB, moved)).toStrictEqual({ ...onB, line: 3 });
  expect(placedComment(onB, changed)).toMatchObject({ id: 1, body: "Why?", line: 2 });
  expect(placedComment(onB, { head: [], worktree: [] })).toBeUndefined();
  expect(placedComment(onB, new Map<string, Versions>().get(path))).toBeUndefined();
});

test("the comment being written is kept with more of the lines around its own once they're read, and is the same one from then on", () => {
  const versions = new Map([[path, unchanged]]);
  const kept = rememberedIn(writing, versions);

  expect(kept).toMatchObject({ ...writing, target: { ...onB, anchor: onB.anchor } });
  expect(kept.target.anchor?.nearby).toBeDefined();
  expect(rememberedIn(kept, versions)).toBe(kept);
  expect(rememberedIn(writing, new Map([["b.txt", unchanged]]))).toBe(writing);
});
