import { expect, test } from "vitest";

import type { Hint } from "./key-hints";
import { pullHintsIn } from "./pull-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

// What each place in the pull request's tab ends its hints with: the keys that move focus through it, and
// then those that work anywhere.
const through = [
  "↓ ↑: Move",
  "Alt+↓ Alt+↑: Section",
  "N: Comments",
  "T: Threads",
  "Shift+G: Send threads",
  "A: Review",
  "P: Pull request",
  "/: Filter",
  "Ctrl+F: Find",
  "F: Files",
  "C: Commits",
  "[ ]: Commit",
  "S: Sidebar",
  "B: Base",
  "H: Head",
  "R: Swap",
];

// An unresolved thread that a diff shows, which the viewer can reply to and resolve.
const thread = { canReply: true, canResolve: true, isResolved: false, unfolded: undefined };

test("a thread has the keys that reply to it, resolve it, send it to an agent, move into its diff and open it on GitHub, and then those that move focus on", () => {
  expect(said(pullHintsIn.thread(thread, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "→: Diff",
    "O: GitHub",
    ...through,
  ]);
});

test("a thread no diff shows has the key that unfolds it in its row, or once it's unfolded, folds it", () => {
  const resolved = { ...thread, isResolved: true };

  expect(said(pullHintsIn.thread({ ...resolved, unfolded: false }, false))).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "→: Unfold",
    "O: GitHub",
    ...through,
  ]);
  expect(said(pullHintsIn.thread({ ...resolved, unfolded: true }, false))).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "←: Fold",
    "O: GitHub",
    ...through,
  ]);
});

test("a thread has no key that replies to it, nor one that resolves it, where GitHub doesn't let the viewer", () => {
  expect(
    said(pullHintsIn.thread({ ...thread, canReply: false, canResolve: false }, false)),
  ).toStrictEqual(["G: Send to agent", "→: Diff", "O: GitHub", ...through]);
});

test("a section's heading has the key that collapses it, or once it's collapsed, expands it", () => {
  expect(said(pullHintsIn.heading(true, false))).toStrictEqual(["←: Collapse", ...through]);
  expect(said(pullHintsIn.heading(false, false))).toStrictEqual(["→: Expand", ...through]);
});

test("a review has the key that opens it on GitHub, and where it says anything, that unfolds it, or folds it", () => {
  expect(said(pullHintsIn.item({ unfolded: undefined, onGitHub: true }, false))).toStrictEqual([
    "O: GitHub",
    ...through,
  ]);
  expect(said(pullHintsIn.item({ unfolded: false, onGitHub: true }, false))).toStrictEqual([
    "→: Unfold",
    "O: GitHub",
    ...through,
  ]);
  expect(said(pullHintsIn.item({ unfolded: true, onGitHub: true }, false))).toStrictEqual([
    "←: Fold",
    "O: GitHub",
    ...through,
  ]);
});

test("what Enter presses says what that does, and has no key that opens GitHub while there's no page to open", () => {
  expect(
    said(pullHintsIn.item({ enter: "Try again", onGitHub: false }, true)).slice(0, 2),
  ).toStrictEqual(["↩: Try again", "↓ ↑: Move"]);
});

test("the pull request's bar has the keys that move focus into its overview and open it on GitHub only once it's read", () => {
  expect(said(pullHintsIn.bar(true, false))).toStrictEqual([
    "Enter: Open",
    "→: Overview",
    "O: GitHub",
    ...through,
  ]);
  expect(said(pullHintsIn.bar(false, false))).toStrictEqual(["Enter: Open", ...through]);
});

test("the note to an agent has the keys that send it, move to another agent, start a new line and close the menu", () => {
  expect(said(pullHintsIn.sendNote(false))).toStrictEqual([
    "Enter: Send",
    "↓ ↑: Agent",
    "Shift+Enter: New line",
    "Esc: Close",
  ]);
  expect(said(pullHintsIn.sendNote(true))).toStrictEqual([
    "↩: Send",
    "↓ ↑: Agent",
    "⇧↩: New line",
    "Esc: Close",
  ]);
});
