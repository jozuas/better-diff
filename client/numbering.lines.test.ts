import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedEarlier } from "../test/comments";
import { mergeBase } from "../test/merge-base";
import { hasLine, reviewedFile } from "./numbering";
import type { CommentableDiff } from "./numbering";

type Given = Parameters<typeof reviewedFile>[1];

// Whether the diff, as read, has each line of a version with as many, on the side its comments are
// kept on.
function hasEach(
  file: CommentableDiff,
  read: Given,
  count: number,
  on: Pick<Parameters<typeof hasLine>[1], "side" | "base">,
): boolean[] {
  const numbering = reviewedFile(file, read)?.numbering;

  return Array.from(
    { length: count },
    (_, at) => numbering !== undefined && hasLine(numbering, { ...on, line: at + 1 }),
  );
}

type Has = "commit" | "head" | "index";

// The versions between the one a diff shows the lines of, and HEAD, or the worktree, that have to have
// a line of that for the diff to: a committed diff goes to the commit, one since the last review from
// what was reviewed, which is the commit too, and the uncommitted ones from HEAD to the index, and
// from that to the worktree.
const through = {
  committed: { head: ["commit"], worktree: ["commit", "head", "index"] },
  sinceReview: { head: ["commit"], worktree: [] },
  staged: { head: [], worktree: ["index"] },
  unstaged: { head: ["index"], worktree: [] },
} as const satisfies Record<CommentableDiff["diff"], Record<"head" | "worktree", readonly Has[]>>;

test("a diff has a line of HEAD, or of the worktree, where each version between that and the one it shows has it", () => {
  fc.assert(
    fc.property(
      committedEarlier,
      fc.constantFrom("committed", "sinceReview", "staged", "unstaged"),
      ({ commit, toHead, since: { versions, diffs } }, diff) => {
        const all = { ...versions, commit };

        const uncommitted = {
          path: "a.txt",
          staged: diffs.staged.hunks,
          unstaged: diffs.unstaged.hunks,
        };

        const committed = { ...uncommitted, toHead };

        const review = {
          committed,
          sinceReview: committed,
          staged: uncommitted,
          unstaged: uncommitted,
        }[diff];

        for (const [version, side] of [
          ["head", "old"],
          ["worktree", "new"],
        ] as const) {
          expect(
            hasEach({ diff, path: "a.txt" }, { review }, versions[version].length, { side }),
          ).toStrictEqual(
            versions[version].map((text) =>
              through[diff][version].every((each) => all[each].includes(text)),
            ),
          );
        }
      },
    ),
  );
});

test("a diff has a line of the merge base where what it goes from has it, and one that isn't read with it, none", () => {
  const on = { side: "old", base: mergeBase } as const;

  fc.assert(
    fc.property(committedEarlier, ({ commit, toHead, since: { versions } }) => {
      const review = {
        path: "a.txt",
        staged: [],
        unstaged: [],
        toBase: { commit: mergeBase.commit, lines: toHead },
      };

      expect(
        hasEach(
          { diff: "sinceReview", path: "a.txt", base: mergeBase },
          { review },
          versions.head.length,
          on,
        ),
      ).toStrictEqual(versions.head.map((text) => commit.includes(text)));
      expect(hasEach({ diff: "sinceReview", path: "a.txt" }, { review }, 3, on)).toStrictEqual([
        false,
        false,
        false,
      ]);
    }),
  );
});

test("a diff that can't be numbered by has no line, and one since the last review, read without how it's numbered, the worktree's alone", () => {
  const file = { diff: "committed", path: "a.txt" } as const;
  const since = { diff: "sinceReview", path: "a.txt" } as const;

  expect(
    hasEach(file, { review: { path: "a.txt", unstaged: [] } }, 1, { side: "old" }),
  ).toStrictEqual([false]);
  expect(
    hasEach(file, { review: { path: "a.txt", staged: [] } }, 1, { side: "new" }),
  ).toStrictEqual([false]);
  expect(hasEach(since, {}, 1, { side: "new" })).toStrictEqual([true]);
  expect(reviewedFile(since, {})?.numbering.head.has(1)).toBe(false);
});

test("a committed diff's file has what the diffs shown go between, and another's hasn't, whether or not it goes from the merge base", () => {
  const review = { path: "a.txt", staged: [], unstaged: [] };
  const shown = { from: "aaaa", to: "bbbb" };

  for (const base of [{}, { base: mergeBase }]) {
    expect(
      reviewedFile({ diff: "committed", path: "a.txt", ...base }, { review }, shown)?.between,
    ).toBe(shown);
    expect(
      reviewedFile({ diff: "unstaged", path: "a.txt", ...base }, { review }, shown)?.between,
    ).toBeUndefined();
  }
});
