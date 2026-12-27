import { expect, test } from "vitest";

import { remembered } from "../shared/placing";
import { reviewed } from "../test/comments";
import { hunkOf } from "../test/hunk-lines";
import { lineAt } from "../test/line-at";
import { reviewOf } from "./attachment";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";

const lines = ["a", "\tb é", "c", "d"];

const squeezed = ["a", "bé", "c", "d"];

// A comment on the worktree's line at the index, or on those from the one at the other to it.
function commentOn(index: number, from?: number): ReviewComment {
  const on = { path: "a.txt", side: "new", ...lineAt(lines, index) } as const;

  const target =
    from === undefined ? on : { ...on, start: { side: "new", ...lineAt(lines, from) } as const };

  return {
    ...remembered(target, { head: squeezed, worktree: squeezed }),
    id: 1,
    body: "Why?",
  };
}

// What the comment is sent as once HEAD and the worktree have those lines, and the hunk changes the
// first to the second, if anything does: the line it's sent on, and what it says there.
function sentOnce(comment: ReviewComment, head: string[], worktree = head, hunk: string[] = []) {
  function diffOf({ diff }: CommentedFile) {
    return {
      kind: "text" as const,
      hunks: diff === "unstaged" && hunk.length > 0 ? [hunkOf(1, 1, hunk)] : [],
      contents: (diff === "unstaged" ? worktree : head).map((text) => ({ text, runs: [] })),
      review: reviewed,
    };
  }

  return reviewOf("/w", [comment], diffOf).attachments.flatMap(({ comments }) =>
    comments.map(({ side, lineNumber, body }) => [side, lineNumber, body]),
  );
}

test("a comment sent on the line in the place of the one it was made on says what that said, as it was, and one still on its own doesn't", () => {
  const comment = commentOn(1);

  expect(sentOnce(comment, ["a", "x", "c", "d"])).toStrictEqual([
    ["new", 2, "Why?\n\nIts line's changed since. It was made on:\n\n    \tb é"],
  ]);
  expect(sentOnce(comment, ["a", "c", "d"])).toStrictEqual([
    ["new", 1, "Why?\n\nIts line's been removed since. It was made on:\n\n    \tb é"],
  ]);
  expect(sentOnce(comment, ["0", ...lines])).toStrictEqual([["new", 3, "Why?"]]);
});

test("a comment on several lines says what all of them said once one's changed", () => {
  expect(sentOnce(commentOn(2, 1), ["a", "x", "c", "d"])).toStrictEqual([
    [
      "new",
      3,
      "Lines 2\u20133: Why?\n\nIts lines have changed since. It was made on:\n\n    \tb é\n    c",
    ],
  ]);
});

test("a comment sent on its line as the uncommitted changes remove it doesn't say what it said, as that's what's sent with it", () => {
  const hunk = [" a", "-\tb é", "+x", " c", " d"];

  expect(sentOnce(commentOn(1), lines, ["a", "x", "c", "d"], hunk)).toStrictEqual([
    ["old", 2, "Why?"],
  ]);
});
