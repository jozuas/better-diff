import { expect, test } from "vitest";

import { said } from "../test/hints";
import { hintsIn } from "./key-hints";

test.each([
  [true, ["↓ ↑: Move", "↩: Pick", "Esc: Close"]],
  [false, ["↓ ↑: Move", "Enter: Pick", "Esc: Close"]],
])(
  "a picker, on a Mac: %s, has the keys that move through its rows, pick one and close it",
  (mac, hints) => {
    expect(said(hintsIn.picker(2, undefined, mac))).toStrictEqual(hints);
  },
);

test.each([
  ["keeps its branch, where it isn't kept", "refs/heads/main", "Shift+Enter: Keep for branch"],
  ["forgets it, where it is", null, "Shift+Enter: Forget"],
])("a picker whose active row can be kept has the key that %s", (_, base, hint) => {
  const kept = { branch: "refs/heads/fix-login", base };

  expect(said(hintsIn.picker(2, kept, false))).toStrictEqual([
    "↓ ↑: Move",
    "Enter: Pick",
    hint,
    "Esc: Close",
  ]);
});

test("a picker has the keys that move through its rows only with several, and that picks one only with any", () => {
  expect(said(hintsIn.picker(1, undefined, false))).toStrictEqual(["Enter: Pick", "Esc: Close"]);
  expect(said(hintsIn.picker(0, undefined, false))).toStrictEqual(["Esc: Close"]);
});
