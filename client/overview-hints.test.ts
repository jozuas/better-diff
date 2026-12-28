import * as fc from "fast-check";
import { expect, test } from "vitest";

import { bothWays, elsewhere, leading, reviewing, said, someWays } from "../test/hints";
import { overviewHints } from "./overview-hints";

// In a part of an overview with others, over files, with Files in the sidebar.
const part = {
  more: undefined,
  hasSince: false,
  hasPage: true,
  list: "files",
  moves: bothWays,
  files: bothWays,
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

test("a part of a pull request's overview has E, first, while its text can fold", () => {
  expect(said(overviewHints({ ...part, more: "Show more" }, false))).toStrictEqual([
    "E: Show more",
    ...said(overviewHints(part, false)),
  ]);
});

test("a commit's bar, which has no page on GitHub, has the same keys but O", () => {
  expect(said(overviewHints({ ...part, hasPage: false }, false))).toStrictEqual(
    said(overviewHints(part, false)).filter((hint) => hint !== "O: GitHub"),
  );
});

test("what's over a view's diffs has the arrows that move focus on, to another part or a bar, or a file's, only the ways they lead somewhere", () => {
  fc.assert(
    fc.property(someWays, someWays, (moves, files) => {
      expect(said(overviewHints({ ...part, moves, files }, false))).toStrictEqual(
        leading(leading(said(overviewHints(part, false)), "Move", moves), "File", files),
      );
    }),
  );
});

test("a part of a pull request's overview has → while it says what's changed since the viewer's review", () => {
  expect(
    said(overviewHints({ ...part, more: "Show more", hasSince: true }, false)).slice(0, 3),
  ).toStrictEqual(["E: Show more", "→: Since your review", "↓ ↑: Move"]);
});
