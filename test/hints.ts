import type { Hint } from "../client/key-hints";

// Each hint as the strip shows it: its keys, and what they do.
export function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

// The keys a review goes on by, and the others that work anywhere in the panel, in the strip's order.
export const reviewing = ["A: Review", "T: Threads", "N: Comments"];

export const elsewhere = [
  "Shift+G: Send threads",
  "U: Restore review",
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
