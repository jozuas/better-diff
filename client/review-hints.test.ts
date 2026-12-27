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

test("the review's message has the keys that press its buttons, while those can be pressed, and those that move on and back, where there's anywhere to", () => {
  expect(
    said(hintsInReview.message(submits, { over: "Notice", under: "Verdict" }, false)),
  ).toStrictEqual([
    "Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "Shift+Enter: New line",
    "↓: Verdict",
    "↑: Notice",
    "Esc: Close",
  ]);
  expect(said(hintsInReview.message(neither, { over: none, under: none }, true))).toStrictEqual([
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

test("a button of the review has Enter for what it does, beside the keys that press its others, and those that move focus where it is, if any do, and Escape for what that does then", () => {
  const pressing = { submits: hintsInReview.submits(submits, false), leaves: "Cancel" };

  const dismissing = { does: "Dismiss", among: "notices" } as const;
  const sending = { does: submits.second, leaves: "Keep", among: "footer" } as const;

  expect(said(hintsInReview.button(dismissing, pressing, false))).toStrictEqual([
    "Enter: Dismiss",
    "Ctrl+Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "↓ ↑: Move",
    "Esc: Cancel",
  ]);
  expect(said(hintsInReview.button(sending, pressing, false))).toStrictEqual([
    "Enter: Send to agent\u2026",
    "Ctrl+Enter: Approve\u2026",
    "↑: Move",
    "Esc: Keep",
  ]);
  expect(said(hintsInReview.button({ does: "Open on GitHub" }, pressing, false))).toStrictEqual([
    "Enter: Open on GitHub",
    "Ctrl+Enter: Approve\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "Esc: Cancel",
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
