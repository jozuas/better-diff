import { expect, test } from "vitest";

import { bothWays, elsewhere, reviewing, said, withoutSwap } from "../test/hints";
import { threadHints } from "./thread-hints";

// An unresolved thread, which the viewer can reply to and resolve.
const unresolved = {
  canReply: true,
  canResolve: true,
  isResolved: false,
  onAgent: undefined,
  folded: false,
  hasMore: false,
  hasFolded: false,
  hasUnfolded: false,
  isOnFile: false,
  list: "files",
  mark: "Reviewed",
  files: bothWays,
} as const;

test("a thread has the keys that reply to it, resolve it, send it to an agent and open it on GitHub, then those that move focus on from it, those that act on its file, and the one that moves back to its lines", () => {
  expect(said(threadHints(unresolved, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "↓ ↑: Move",
    ...withoutSwap(reviewing),
    "V: Reviewed",
    "Alt+↓ Alt+↑: File",
    "Esc: Lines",
    "O: GitHub",
    ...withoutSwap(elsewhere),
  ]);
});

test("a thread on its file as a whole, which has no lines, has the key that moves back to the file's bar", () => {
  expect(said(threadHints(unresolved, false))).toContain("Esc: Lines");
  expect(said(threadHints({ ...unresolved, isOnFile: true }, false))).toContain("Esc: File bar");
});

test("the keys that move focus on from an unresolved thread say there has to be another, and from a resolved one, any", () => {
  const move = { keys: "↓ ↑", does: "Move" };
  const next = { keys: "T", does: "Threads" };

  expect(threadHints(unresolved, false)).toStrictEqual(
    expect.arrayContaining([
      { ...move, needs: "otherThreads" },
      { ...next, needs: "otherThreads" },
    ]),
  );
  expect(threadHints({ ...unresolved, isResolved: true }, false)).toStrictEqual(
    expect.arrayContaining([
      { ...move, needs: "threads" },
      { ...next, needs: "threads" },
    ]),
  );
});

test("a resolved thread has the key that unresolves it, and that unfolds it, or once it's unfolded, folds it", () => {
  const resolved = { ...unresolved, isResolved: true };

  expect(said(threadHints({ ...resolved, folded: true }, false)).slice(0, 5)).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "→: Unfold",
    "↓ ↑: Move",
  ]);
  expect(said(threadHints(resolved, false)).slice(0, 5)).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "←: Fold",
    "↓ ↑: Move",
  ]);
});

test("while the sidebar lists a thread, it has the key that moves back to its row there, whether it's resolved or not, and that unfolds it, but none that folds it", () => {
  const listed = { ...unresolved, list: "pull" } as const;
  const resolved = { ...listed, isResolved: true };

  expect(said(threadHints(listed, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "↓ ↑: Move",
  ]);
  expect(said(threadHints(resolved, false)).slice(3, 5)).toStrictEqual([
    "←: Pull request",
    "↓ ↑: Move",
  ]);
  expect(said(threadHints({ ...resolved, folded: true }, false)).slice(3, 6)).toStrictEqual([
    "→: Unfold",
    "←: Pull request",
    "↓ ↑: Move",
  ]);
});

test("a thread that leaves some of it out has the key that shows it all, once it's unfolded", () => {
  const long = { ...unresolved, hasMore: true };

  expect(said(threadHints(long, false)).slice(2, 5)).toStrictEqual([
    "G: Send to agent",
    "→: Show more",
    "↓ ↑: Move",
  ]);
  expect(
    said(threadHints({ ...long, isResolved: true, folded: true }, false)).slice(3, 5),
  ).toStrictEqual(["→: Unfold", "↓ ↑: Move"]);
});

// The hints of the arrows that fold and unfold.
function arrows(thread: Parameters<typeof threadHints>[0]): string[] {
  return said(threadHints(thread, false)).filter((hint) => /^[←→]/u.test(hint));
}

test("a thread whose comments have anything folded has the key that unfolds it, and once any's been unfolded, first the one that folds it back, unless the thread's folded itself", () => {
  const listed = { ...unresolved, list: "pull" } as const;
  const folded = { ...unresolved, isResolved: true, folded: true } as const;

  expect(arrows({ ...unresolved, hasFolded: true })).toStrictEqual(["→: Show more"]);
  expect(arrows({ ...unresolved, hasUnfolded: true })).toStrictEqual(["←: Fold"]);
  expect(arrows({ ...listed, hasFolded: true, hasUnfolded: true })).toStrictEqual([
    "→: Show more",
    "←: Fold",
  ]);
  expect(arrows({ ...folded, hasFolded: true, hasUnfolded: true })).toStrictEqual(["→: Unfold"]);
  expect(arrows({ ...folded, list: "pull", hasUnfolded: true })).toStrictEqual([
    "→: Unfold",
    "←: Pull request",
  ]);
});

test("a thread sent to an agent has the key that opens that, after the one that sends it", () => {
  const sent = { ...unresolved, onAgent: () => {} };

  expect(said(threadHints(sent, false)).slice(2, 5)).toStrictEqual([
    "G: Send to agent",
    "W: Open agent",
    "↓ ↑: Move",
  ]);
});

test("a thread has no key that replies to it, nor one that resolves it, where GitHub doesn't let the viewer", () => {
  const locked = { ...unresolved, canReply: false, canResolve: false };

  expect(said(threadHints(locked, false)).slice(0, 3)).toStrictEqual([
    "G: Send to agent",
    "↓ ↑: Move",
    "A: Review",
  ]);
});
