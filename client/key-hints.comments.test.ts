import { expect, test } from "vitest";

import { hintsIn } from "./key-hints";
import type { Hint } from "./key-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys: written, does }) => `${written}: ${does}`);
}

// What every place but the filter and the find bar ends its hints with.
const anywhere = [
  "N: Comments",
  "T: Threads",
  "Shift+G: Send threads",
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

test("where a comment's written, the keys save it, start a new line and leave it, or discard it once that's asked", () => {
  expect(said(hintsIn.editor("Comment", false, false))).toStrictEqual([
    "Enter: Comment",
    "Shift+Enter: New line",
    "Esc: Cancel",
  ]);
  expect(said(hintsIn.editor("Save", true, true))).toStrictEqual([
    "↩: Save",
    "⇧↩: New line",
    "Esc: Discard draft",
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

test("the keys of the comments, the threads and the review say what the panel has to have for them, and no others do", () => {
  const nowhere = hintsIn.nowhere({ list: "files", hidden: false }, false);

  expect(nowhere.map(({ does, needs }) => [does, needs]).slice(1, 6)).toStrictEqual([
    ["Comments", "comments"],
    ["Threads", "threads"],
    ["Send threads", "unresolved"],
    ["Review", "review"],
    ["Filter", undefined],
  ]);
  expect(nowhere.filter(({ needs }) => needs !== undefined)).toHaveLength(4);
});

// An unresolved thread, which the viewer can reply to and resolve.
const unresolved = { canReply: true, canResolve: true, isResolved: false, folded: false };

test("a thread has the keys that reply to it, resolve it, send it to an agent and open it on GitHub, and then those that move focus on from it, and back to its lines", () => {
  expect(said(hintsIn.thread(unresolved, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
    "Esc: Lines",
    ...anywhere,
  ]);
});

test("a resolved thread has the key that unresolves it, and that unfolds it, or once it's unfolded, folds it", () => {
  const resolved = { ...unresolved, isResolved: true };

  expect(said(hintsIn.thread({ ...resolved, folded: true }, false)).slice(0, 5)).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "→: Unfold",
    "O: GitHub",
  ]);
  expect(said(hintsIn.thread(resolved, false)).slice(0, 5)).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "←: Fold",
    "O: GitHub",
  ]);
});

test("a thread has no key that replies to it, nor one that resolves it, where GitHub doesn't let the viewer", () => {
  const locked = { ...unresolved, canReply: false, canResolve: false };

  expect(said(hintsIn.thread(locked, false)).slice(0, 3)).toStrictEqual([
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
  ]);
  expect(said(hintsIn.threadItem({ ...locked, shown: true }, false))).toStrictEqual([
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
    "→: Diff",
  ]);
});

test("a thread the review lists has the keys that reply to it, resolve it, send it to an agent and open it on GitHub, and then those that move focus on from it, and into its diff where one shows it", () => {
  const { folded: _, ...listed } = unresolved;

  expect(said(hintsIn.threadItem({ ...listed, shown: true }, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
    "→: Diff",
  ]);
  expect(
    said(hintsIn.threadItem({ ...listed, isResolved: true, shown: false }, false)),
  ).toStrictEqual(["Enter: Reply", "D: Unresolve", "G: Send to agent", "O: GitHub", "↓ ↑: Move"]);
});

test("the note to an agent has the keys that send it, move to another agent, start a new line and close the menu", () => {
  expect(said(hintsIn.sendNote(false))).toStrictEqual([
    "Enter: Send",
    "↓ ↑: Agent",
    "Shift+Enter: New line",
    "Esc: Close",
  ]);
  expect(said(hintsIn.sendNote(true))).toStrictEqual([
    "↩: Send",
    "↓ ↑: Agent",
    "⇧↩: New line",
    "Esc: Close",
  ]);
});
