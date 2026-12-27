import { expect, test } from "vitest";

import type { Hint } from "./key-hints";
import { hintsInReview } from "./review-hints";

function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

const { does: none } = { does: undefined };

test("the review's message has the key that does what its first button does, while that can be pressed, and the one that moves on, where there's anywhere to", () => {
  expect(said(hintsInReview.message("Approve", "Verdict", false))).toStrictEqual([
    "Enter: Approve",
    "Shift+Enter: New line",
    "↓: Verdict",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.message(none, none, true))).toStrictEqual([
    "⇧↩: New line",
    "Esc: Close",
  ]);
});

test("the review's verdict has the keys that choose another, beside those of its message", () => {
  expect(said(hintsInReview.verdict("Approve", "Comments", false))).toStrictEqual([
    "Enter: Approve",
    "← →: Choose",
    "↓: Comments",
    "↑: Message",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.verdict(none, none, false))).toStrictEqual([
    "← →: Choose",
    "↑: Message",
    "Esc: Close",
  ]);
});

test("the question asked before a review's posted has the key that answers it and the one that takes it back, and the menu of agents those of a menu", () => {
  expect(said(hintsInReview.postQuestion("Post", false))).toStrictEqual([
    "Enter: Post",
    "Esc: Cancel",
  ]);
  expect(said(hintsInReview.agentMenu(false))).toStrictEqual([
    "Enter: Send",
    "↓ ↑: Move",
    "Esc: Close",
  ]);
});
