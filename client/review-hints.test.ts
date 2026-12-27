import { expect, test } from "vitest";

import type { Hint } from "./key-hints";
import { hintsInReview } from "./review-hints";

function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

const { does: none } = { does: undefined };

const submits = { first: "Approve\u2026", second: "Send to agent\u2026" };
const neither = { first: none, second: none };

test("the keys that press the review's buttons from anywhere in it are each there while its button can be pressed", () => {
  expect(said(hintsInReview.submits(submits, true))).toStrictEqual([
    "⌘↩: Approve\u2026",
    "⇧⌘↩: Send to agent\u2026",
  ]);
  expect(said(hintsInReview.submits({ ...submits, first: none }, false))).toStrictEqual([
    "Ctrl+Shift+Enter: Send to agent\u2026",
  ]);
  expect(said(hintsInReview.submits({ ...submits, second: none }, false))).toStrictEqual([
    "Ctrl+Enter: Approve\u2026",
  ]);
});

test("the review's message has the keys that press its buttons, while those can be pressed, and the one that moves on, where there's anywhere to", () => {
  expect(said(hintsInReview.message(submits, "Verdict", false))).toStrictEqual([
    "Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "Shift+Enter: New line",
    "↓: Verdict",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.message(neither, none, true))).toStrictEqual([
    "⇧↩: New line",
    "Esc: Close",
  ]);
});

test("the review's verdict has the keys that choose another, beside those of its message", () => {
  expect(said(hintsInReview.verdict(submits, "Comments", false))).toStrictEqual([
    "Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "← →: Choose",
    "↓: Comments",
    "↑: Message",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.verdict(neither, none, false))).toStrictEqual([
    "← →: Choose",
    "↑: Message",
    "Esc: Close",
  ]);
});

test("a button of the review has Enter for what it does, beside the keys that press its others, and the one that moves focus up from its footer, and Escape for what that does then", () => {
  const pressing = hintsInReview.submits(submits, false);

  const dismissing = { does: "Dismiss", leaves: "Close", movesUp: false };
  const sending = { does: submits.second, leaves: "Keep", movesUp: true };

  expect(said(hintsInReview.button(dismissing, pressing, false))).toStrictEqual([
    "Enter: Dismiss",
    "Ctrl+Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.button(sending, pressing, false))).toStrictEqual([
    "Enter: Send to agent\u2026",
    "Ctrl+Enter: Approve\u2026",
    "↑: Move",
    "Esc: Keep",
  ]);
});

test("the question asked before a review's posted has the key that answers it and the one that takes it back, and the menu of agents those of a menu", () => {
  expect(said(hintsInReview.question("Post", false))).toStrictEqual(["Enter: Post", "Esc: Cancel"]);
  expect(said(hintsInReview.agentMenu(false))).toStrictEqual([
    "Enter: Send",
    "↓ ↑: Move",
    "Esc: Close",
  ]);
});
