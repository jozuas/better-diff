import { expect, test } from "vitest";

import { overviewHints } from "./overview-hints";

function said(more?: string, list?: "commits"): string[] {
  return overviewHints({ more, list }, false).map(({ keys, does }) => `${keys}: ${does}`);
}

test("a part of a pull request's overview has E while its text can fold, O, and the keys that move focus from it, and then those that work anywhere", () => {
  const moves = ["O: GitHub", "↓ ↑: Move", "Alt+↓ Alt+↑: File"];
  const both = said("Show more", "commits");

  expect(both.slice(0, 5)).toStrictEqual(["E: Show more", ...moves, "←: Commit list"]);
  expect(both).toContain("P: Pull request");
  expect(said("Show less").slice(0, 5)).toStrictEqual(["E: Show less", ...moves, "←: File list"]);
  expect(said().slice(0, 4)).toStrictEqual([...moves, "←: File list"]);
});
