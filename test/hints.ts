import type { Hint } from "../client/key-hints";

// The same without the key that swaps what's compared, as with focus on a thread, which that replies to.
export function withoutSwap(shown: readonly string[]): string[] {
  return shown.filter((each) => !each.startsWith("R: "));
}

// Each hint as the strip shows it: its keys, and what they do.
export function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

// The key that swaps what's compared back, those a review goes on by, and the others that work anywhere in
// the panel, in the strip's order.
export const reviewing = ["R: Swap back", "A: Review", "T: Threads", "N: Comments"];

export const elsewhere = [
  "Shift+G: Send threads",
  "U: Restore",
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
