import { expect, test } from "vitest";

import { hintsIn, hintsWhile } from "./key-hints";
import type { Hint } from "./key-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys: written, does }) => `${written}: ${does}`);
}

// What every place but the filter and the find bar ends its hints with.
const anywhere = [
  "N: Comments",
  "A: Review",
  "/: Filter",
  "Ctrl+F: Find",
  "F: Files",
  "C: Commits",
  "S: Sidebar",
  "B: Base",
  "H: Head",
  "R: Swap",
];

test("a comment has the keys that edit it and delete it, and then those that move focus on from it, and back to its lines", () => {
  expect(said(hintsIn.comment(false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "↓ ↑: Move",
    "←: Lines",
    ...anywhere,
  ]);
});

test("a comment the review lists has the keys that edit it, delete it and discard the review, and then those that move focus on from it", () => {
  expect(said(hintsIn.reviewItem(false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "Shift+Backspace: Discard review",
    "↓ ↑: Move",
    "→: Diff",
  ]);
});

test("the keys of the comments and the review are hinted only while comments are pending, and the others whether or not any is", () => {
  const nowhere = hintsIn.nowhere({ list: "files", hidden: false }, false);

  expect(said(hintsWhile(true, nowhere))).toStrictEqual(["↓: File list", ...anywhere]);
  expect(said(hintsWhile(false, nowhere))).toStrictEqual(["↓: File list", ...anywhere.slice(2)]);
});
