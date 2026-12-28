import * as fc from "fast-check";

import type { Hint } from "../client/key-hints";

// Both ways keys move focus on: to what's after something, and to what's before it.
export const bothWays = [1, -1] as const;

// Some of them, or none.
export const someWays = fc.subarray([...bothWays]);

// Each hint of those shown, but of the keys that do that, which all are where both lead somewhere, only
// the ones that lead those ways.
export function leading(
  shown: readonly string[],
  moved: string,
  ways: readonly (1 | -1)[],
): string[] {
  return shown.flatMap((each) => {
    const [keys = "", does] = each.split(": ");
    const [on = "", back = ""] = keys.split(" ");
    const left = ways.map((way) => ({ 1: on, [-1]: back })[way]);

    return does === moved && back !== ""
      ? left.slice(0, 1).map(() => `${left.join(" ")}: ${does}`)
      : [each];
  });
}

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
