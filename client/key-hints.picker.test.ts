import { expect, test } from "vitest";

import { hintsIn } from "./key-hints";
import type { Hint } from "./key-hints";

// Each hint as the strip shows it: its keys, and what they do.
function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys: written, does }) => `${written}: ${does}`);
}

test.each([
  [true, ["↓ ↑: Move", "↩: Pick", "Esc: Close"]],
  [false, ["↓ ↑: Move", "Enter: Pick", "Esc: Close"]],
])(
  "a picker, on a Mac: %s, has the keys that move through its rows, pick one and close it",
  (mac, hints) => {
    expect(said(hintsIn.picker(undefined, mac))).toStrictEqual(hints);
  },
);

test.each([
  ["keeps its branch, where it isn't kept", "refs/heads/main", "Shift+Enter: Keep for branch"],
  ["forgets it, where it is", null, "Shift+Enter: Forget"],
])("a picker whose active row can be kept has the key that %s", (_, base, hint) => {
  const kept = { branch: "refs/heads/fix-login", base };

  expect(said(hintsIn.picker(kept, false))).toStrictEqual([
    "↓ ↑: Move",
    "Enter: Pick",
    hint,
    "Esc: Close",
  ]);
});
