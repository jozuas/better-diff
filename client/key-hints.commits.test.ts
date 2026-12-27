import { expect, test } from "vitest";

import { hintsIn } from "./key-hints";
import type { Hint } from "./key-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

test.each<[boolean, string[]]>([
  [
    false,
    [
      "↓ ↑: Move",
      "→: Diff",
      "Shift+↓ Shift+↑: Select",
      "Esc: All commits",
      "Alt+↓ Alt+↑: Group",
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
    ],
  ],
  [
    true,
    [
      "↓ ↑: Move",
      "→: Diff",
      "⇧↓ ⇧↑: Select",
      "Esc: All commits",
      "⌥↓ ⌥↑: Group",
      "N: Comments",
      "T: Threads",
      "⇧G: Send threads",
      "A: Review",
      "/: Filter",
      "⌘F: Find",
      "F: Files",
      "C: Commits",
      "P: Pull request",
      "[ ]: Commit",
      "S: Sidebar",
      "B: Base",
      "H: Head",
      "R: Swap",
    ],
  ],
])(
  "a commit's row, on a Mac: %s, has the keys that move focus, select more commits or none, and pick what's compared, and none that act",
  (mac, hints) => {
    expect(said(hintsIn.commit(false, mac))).toStrictEqual(hints);
  },
);

test("the Escape key on the row of one of several commits selected is said to select just the one", () => {
  const one = said(hintsIn.commit(false, false));

  expect(said(hintsIn.commit(true, false))).toStrictEqual(
    one.with(one.indexOf("Esc: All commits"), "Esc: One commit"),
  );
});

test.each<[boolean, string[]]>([
  [
    false,
    [
      "Enter: Show more",
      "↓ ↑: Move",
      "Alt+↓ Alt+↑: Group",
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
    ],
  ],
  [
    true,
    [
      "↩: Show more",
      "↓ ↑: Move",
      "⌥↓ ⌥↑: Group",
      "N: Comments",
      "T: Threads",
      "⇧G: Send threads",
      "A: Review",
      "/: Filter",
      "⌘F: Find",
      "F: Files",
      "C: Commits",
      "P: Pull request",
      "[ ]: Commit",
      "S: Sidebar",
      "B: Base",
      "H: Head",
      "R: Swap",
    ],
  ],
])(
  "the row that lists more commits, on a Mac: %s, has Enter, which presses it, and the keys that move focus",
  (mac, hints) => {
    expect(said(hintsIn.moreCommits(mac))).toStrictEqual(hints);
  },
);

test.each<[boolean, string[]]>([
  [
    false,
    [
      "↓ ↑: Move",
      "→: Diff",
      "Alt+↓ Alt+↑: Group",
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
    ],
  ],
  [
    true,
    [
      "↓ ↑: Move",
      "→: Diff",
      "⌥↓ ⌥↑: Group",
      "N: Comments",
      "T: Threads",
      "⇧G: Send threads",
      "A: Review",
      "/: Filter",
      "⌘F: Find",
      "F: Files",
      "C: Commits",
      "P: Pull request",
      "[ ]: Commit",
      "S: Sidebar",
      "B: Base",
      "H: Head",
      "R: Swap",
    ],
  ],
])(
  "the uncommitted changes' row, on a Mac: %s, has the keys that move focus, and none that act",
  (mac, hints) => {
    expect(said(hintsIn.uncommitted(mac))).toStrictEqual(hints);
  },
);
