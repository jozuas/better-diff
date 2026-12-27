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
  "P: Pull request",
  "[ ]: Commit",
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

test("where a reply that can resolve its thread is written, a key has it do, after the one that saves it", () => {
  expect(said(hintsIn.editor("Reply", false, true, "Reply and resolve"))).toStrictEqual([
    "↩: Reply",
    "⌘↩: Reply and resolve",
    "⇧↩: New line",
    "Esc: Cancel",
  ]);
  expect(said(hintsIn.editor("Save", false, false, "Save and resolve"))[1]).toBe(
    "Ctrl+Enter: Save and resolve",
  );
});

test("a comment the review lists has the keys that edit it, delete it and discard the review, those that move focus on from it, and the one that posts or sends the review, and a reply the sidebar lists, neither of those that act on the review", () => {
  expect(said(hintsIn.reviewItem({ discardable: true }, false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "Shift+Backspace: Discard review",
    "↓ ↑: Move",
    "→: Diff",
    "Ctrl+Enter: Post or send",
  ]);
  expect(said(hintsIn.reviewItem({ discardable: false }, false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "↓ ↑: Move",
    "→: Diff",
  ]);
});

test("the keys of the comments, the threads, the review and the pull request say what the panel has to have for them, and no others do", () => {
  const nowhere = hintsIn.nowhere({ list: "files", hidden: false }, false);

  expect(nowhere.map(({ does, needs }) => [does, needs]).slice(1, 6)).toStrictEqual([
    ["Comments", "comments"],
    ["Threads", "threads"],
    ["Send threads", "unresolved"],
    ["Review", "review"],
    ["Filter", undefined],
  ]);
  expect(nowhere.find(({ needs }) => needs === "pull")?.does).toBe("Pull request");
  expect(nowhere.filter(({ needs }) => needs !== undefined)).toHaveLength(5);
});

// An unresolved thread, which the viewer can reply to and resolve.
const unresolved = {
  canReply: true,
  canResolve: true,
  isResolved: false,
  folded: false,
  list: "files",
} as const;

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

test("while the sidebar lists a thread, it has the key that moves back to its row there, whether it's resolved or not, and that unfolds it, but none that folds it", () => {
  const listed = { ...unresolved, list: "pull" } as const;
  const resolved = { ...listed, isResolved: true };

  expect(said(hintsIn.thread(listed, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "O: GitHub",
  ]);
  expect(said(hintsIn.thread(resolved, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "O: GitHub",
  ]);
  expect(said(hintsIn.thread({ ...resolved, folded: true }, false)).slice(3, 6)).toStrictEqual([
    "→: Unfold",
    "←: Pull request",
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
});
