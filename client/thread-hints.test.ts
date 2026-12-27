import { expect, test } from "vitest";

import { anywhere } from "./key-hints";
import type { Hint } from "./key-hints";
import { threadHints } from "./thread-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

// An unresolved thread, which the viewer can reply to and resolve.
const unresolved = {
  canReply: true,
  canResolve: true,
  isResolved: false,
  folded: false,
  hasMore: false,
  list: "files",
} as const;

test("a thread has the keys that reply to it, resolve it, send it to an agent and open it on GitHub, and then those that move focus on from it, and back to its lines", () => {
  expect(said(threadHints(unresolved, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
    "Esc: Lines",
    ...said(anywhere(false)),
  ]);
});

test("a resolved thread has the key that unresolves it, and that unfolds it, or once it's unfolded, folds it", () => {
  const resolved = { ...unresolved, isResolved: true };

  expect(said(threadHints({ ...resolved, folded: true }, false)).slice(0, 5)).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "→: Unfold",
    "O: GitHub",
  ]);
  expect(said(threadHints(resolved, false)).slice(0, 5)).toStrictEqual([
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

  expect(said(threadHints(listed, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "O: GitHub",
  ]);
  expect(said(threadHints(resolved, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "O: GitHub",
  ]);
  expect(said(threadHints({ ...resolved, folded: true }, false)).slice(3, 6)).toStrictEqual([
    "→: Unfold",
    "←: Pull request",
    "O: GitHub",
  ]);
});

test("a thread that leaves some of it out has the key that shows it all, once it's unfolded", () => {
  const long = { ...unresolved, hasMore: true };

  expect(said(threadHints(long, false)).slice(2, 5)).toStrictEqual([
    "G: Send to agent",
    "→: Show more",
    "O: GitHub",
  ]);
  expect(
    said(threadHints({ ...long, isResolved: true, folded: true }, false)).slice(3, 5),
  ).toStrictEqual(["→: Unfold", "O: GitHub"]);
});

test("a thread has no key that replies to it, nor one that resolves it, where GitHub doesn't let the viewer", () => {
  const locked = { ...unresolved, canReply: false, canResolve: false };

  expect(said(threadHints(locked, false)).slice(0, 3)).toStrictEqual([
    "G: Send to agent",
    "O: GitHub",
    "↓ ↑: Move",
  ]);
});
