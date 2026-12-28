import { expect, test } from "vitest";

import { elsewhere, reviewing, said } from "../test/hints";
import { hintsIn } from "./key-hints";

test("a commit's row has the keys that move focus, select more commits or none, and pick what's compared, and none that act", () => {
  const rest = ["Esc: All commits", ...reviewing, "Alt+↓ Alt+↑: Group", ...elsewhere];

  expect(said(hintsIn.commit({ ranged: false, others: true }, false))).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    "Shift+↓ Shift+↑: Select",
    ...rest,
  ]);
  expect(said(hintsIn.commit({ ranged: false, others: false }, false))).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    ...rest,
  ]);
});

test("the Escape key on the row of one of several commits selected is said to select just the one", () => {
  const one = said(hintsIn.commit({ ranged: false, others: true }, false));

  expect(said(hintsIn.commit({ ranged: true, others: true }, false))).toStrictEqual(
    one.with(one.indexOf("Esc: All commits"), "Esc: One commit"),
  );
});

test("the row that lists more commits has Enter, which presses it, and the keys that move focus", () => {
  expect(said(hintsIn.moreCommits(false))).toStrictEqual([
    "Enter: Show more",
    "↓ ↑: Move",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
});

test("the uncommitted changes' row has the keys that move focus, and none that act", () => {
  expect(said(hintsIn.uncommitted(false))).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    ...reviewing,
    "Alt+↓ Alt+↑: Group",
    ...elsewhere,
  ]);
});

test("on a Mac, the keys of commits' rows, and those that work anywhere, are written in its symbols", () => {
  expect(said(hintsIn.commit({ ranged: false, others: true }, true))).toStrictEqual([
    "↓ ↑: Move",
    "→: Diff",
    "⇧↓ ⇧↑: Select",
    "Esc: All commits",
    "R: Swap back",
    "A: Review",
    "T: Threads",
    "N: Comments",
    "⌥↓ ⌥↑: Group",
    "⇧G: Send threads",
    "U: Restore",
    "P: Pull request",
    "/: Filter",
    "⌘F: Find",
    "F: Files",
    "C: Commits",
    "[ ]: Commit",
    "S: Sidebar",
    "B: Base",
    "H: Head",
    "R: Swap",
  ]);
  expect(said(hintsIn.moreCommits(true))[0]).toBe("↩: Show more");
  expect(said(hintsIn.uncommitted(true))).toContain("⌥↓ ⌥↑: Group");
});
