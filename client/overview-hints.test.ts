import { expect, test } from "vitest";

import { elsewhere, reviewing, said } from "../test/hints";
import { overviewHints } from "./overview-hints";

// In a part of an overview with others, over files, with Files in the sidebar.
const part = {
  more: undefined,
  hasSince: false,
  list: "files",
  moves: true,
  files: true,
} as const;

test("a part of a pull request's overview has the keys that move focus from it, those a review goes on by, O, and then those that work anywhere", () => {
  expect(said(overviewHints(part, false))).toStrictEqual([
    "↓ ↑: Move",
    ...reviewing,
    "Alt+↓ Alt+↑: File",
    "O: GitHub",
    "←: File list",
    ...elsewhere,
  ]);
  expect(said(overviewHints({ ...part, list: "commits" }, false))).toContain("←: Commit list");
});

test("a part of a pull request's overview has E, first, while its text can fold, and the keys that move focus only where there's anything to move it to", () => {
  const all = said(overviewHints(part, false));

  expect(said(overviewHints({ ...part, more: "Show more" }, false))).toStrictEqual([
    "E: Show more",
    ...all,
  ]);
  expect(said(overviewHints({ ...part, moves: false }, false))).toStrictEqual(
    all.filter((hint) => hint !== "↓ ↑: Move"),
  );
  expect(said(overviewHints({ ...part, files: false }, false))).toStrictEqual(
    all.filter((hint) => hint !== "Alt+↓ Alt+↑: File"),
  );
});

test("a part of a pull request's overview has → while it says what's changed since the viewer's review", () => {
  expect(
    said(overviewHints({ ...part, more: "Show more", hasSince: true }, false)).slice(0, 3),
  ).toStrictEqual(["E: Show more", "→: Since your review", "↓ ↑: Move"]);
});
