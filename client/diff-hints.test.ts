import * as fc from "fast-check";
import { expect, test } from "vitest";

import { bothWays, elsewhere, leading, reviewing, said, someWays } from "../test/hints";
import { fileActions, hunkActions, lineActions, modeActions } from "./actions";
import type { IconAction } from "./actions";
import { diffHintsIn } from "./diff-hints";
import type { Acted } from "./key-hints";

// The actions, on the buttons of a bar.
function on(actions: Acted["actions"], bar = "bar"): Acted {
  return { actions, bar };
}

// Files shows, and the file can be marked as reviewed, with bars and files on both sides.
const shown = { list: "files", mark: "Reviewed", moves: bothWays, files: bothWays } as const;
const nothing = on([]);

type Moves = Pick<Parameters<typeof diffHintsIn.fileBar>[0], "moves" | "files">;

// A hunk with unchanged lines above it, which the view shows whole, and in its lines, on the new side,
// others beside it, on both sides.
const hunk = { ...shown, more: true, moreFile: true, isTall: false };
const lines = { commentable: true, widens: true, crosses: "old" } as const;

test("a file's bar has its actions' keys, once its diff is read, and E while it shows or hides the diff", () => {
  const { untracked } = fileActions;
  const rest = ["↓ ↑: Move", ...reviewing, "Alt+↓ Alt+↑: File", "←: File list", ...elsewhere];

  expect(
    said(diffHintsIn.fileBar({ part: on(untracked), more: "Show diff", ...shown }, false)),
  ).toStrictEqual(["Enter: Stage", "Backspace: Delete", "V: Reviewed", "E: Show diff", ...rest]);
  expect(
    said(diffHintsIn.fileBar({ part: undefined, more: undefined, ...shown }, false)),
  ).toStrictEqual(["V: Reviewed", ...rest]);
});

test("each place in a diff has the arrows that move focus on, to another bar or line, or a file's bar, only the ways they lead somewhere", () => {
  const acted = { part: nothing, file: undefined, ...hunk };
  const all = { moves: bothWays, files: bothWays };

  fc.assert(
    fc.property(someWays, someWays, (moves, files) => {
      for (const hintsOf of [
        (ways: Moves) =>
          diffHintsIn.fileBar({ part: undefined, more: undefined, ...shown, ...ways }, false),
        (ways: Moves) => diffHintsIn.modeBar({ ...acted, ...ways }, false),
        (ways: Moves) => diffHintsIn.hunkBar({ ...acted, ...ways }, false),
        (ways: Moves) => diffHintsIn.lines({ ...acted, ...ways }, lines, false),
      ]) {
        expect(said(hintsOf({ moves, files }))).toStrictEqual(
          leading(leading(said(hintsOf(all)), "Move", moves), "File", files),
        );
      }
    }),
  );
});

test("a mode change's bar has its actions' keys, and its file's with Shift, named as the file's", () => {
  expect(
    said(
      diffHintsIn.modeBar(
        { part: on(modeActions.staged), file: on(fileActions.staged), ...shown },
        false,
      ),
    ),
  ).toStrictEqual([
    "Enter: Unstage Mode Change",
    "↓ ↑: Move",
    ...reviewing,
    "V: Reviewed",
    "Shift+Enter: Unstage File",
    "Alt+↓ Alt+↑: File",
    "←: File list",
    ...elsewhere,
  ]);
});

test("a hunk's bar has its actions' keys, those that select its lines and move focus, those a review goes on by, and then its file's with Shift, and those that show more of the file", () => {
  expect(
    said(
      diffHintsIn.hunkBar(
        { part: on(hunkActions.modified), file: on(fileActions.modified), ...hunk },
        false,
      ),
    ),
  ).toStrictEqual([
    "Enter: Stage Hunk",
    "Backspace: Discard Hunk",
    "→: Lines",
    "↓ ↑: Move",
    ...reviewing,
    "V: Reviewed",
    "Shift+Enter: Stage File",
    "Shift+Backspace: Discard File",
    "E: Lines above",
    "Shift+E: Entire file",
    "Alt+↓ Alt+↑: File",
    "←: File list",
    ...elsewhere,
  ]);
});

test("a hunk taller than the view has the key that reads on in it, after those that move focus", () => {
  const keys = { part: nothing, file: undefined, ...hunk };
  const hints = said(diffHintsIn.hunkBar({ ...keys, isTall: true }, false));

  expect(hints.slice(0, 3)).toStrictEqual(["→: Lines", "↓ ↑: Move", "Space: Page down"]);
  expect(hints.toSpliced(2, 1)).toStrictEqual(said(diffHintsIn.hunkBar(keys, false)));
});

test("a hunk's selected lines have their actions' keys, and those that comment on them, move and widen the selection, cross sides and leave them, with those a review goes on by", () => {
  const untracked: IconAction[] = lineActions.untracked;

  expect(
    said(
      diffHintsIn.lines(
        { part: on(untracked), file: on(fileActions.untracked), ...hunk },
        lines,
        false,
      ),
    ),
  ).toStrictEqual([
    "Enter: Stage Lines",
    "Backspace: Discard Lines",
    "M: Comment",
    "↓ ↑: Move",
    ...reviewing,
    "Shift+↓ Shift+↑: Select",
    "←: Side",
    "Esc: Hunk",
    "V: Reviewed",
    "Shift+Enter: Stage File",
    "Shift+Backspace: Delete File",
    "E: Lines above",
    "Shift+E: Entire file",
    "Alt+↓ Alt+↑: File",
    ...elsewhere,
  ]);
});

test.each([
  ["commentable", "M: Comment"],
  ["widens", "Shift+↓ Shift+↑: Select"],
])("a hunk's selected lines have the key that needs it only where they're %s: %s", (need, hint) => {
  const keys = { part: nothing, file: undefined, ...hunk };
  const all = said(diffHintsIn.lines(keys, lines, false));

  expect(said(diffHintsIn.lines(keys, { ...lines, [need]: false }, false))).toStrictEqual(
    all.filter((each) => each !== hint),
  );
});

test("a hunk's selected lines cross to the side that has lines, and from the removed one, the key that would cross from the other goes back to the hunk", () => {
  const { crosses: across, ...inline } = lines;
  const keys = { part: nothing, file: undefined, ...hunk };

  expect(
    ([across, "new", undefined] as const).map((crosses) =>
      said(diffHintsIn.lines(keys, { ...inline, crosses }, false)).filter((hint) =>
        /: (?:Side|Hunk)$/u.test(hint),
      ),
    ),
  ).toStrictEqual([["←: Side", "Esc: Hunk"], ["→: Side", "← Esc: Hunk"], ["Esc: Hunk"]]);
});

test("a hunk, and its lines, have E only with unchanged lines above it to show or hide, and ⇧E only with any in the file", () => {
  const keys = { part: nothing, file: undefined, ...hunk };

  for (const [unchanged, without] of [
    [{ more: false }, ["E: Lines above"]],
    [{ more: false, moreFile: false }, ["E: Lines above", "Shift+E: Entire file"]],
  ] as const) {
    const left = new Set<string>(without);

    expect(said(diffHintsIn.hunkBar({ ...keys, ...unchanged }, false))).toStrictEqual(
      said(diffHintsIn.hunkBar(keys, false)).filter((hint) => !left.has(hint)),
    );
    expect(said(diffHintsIn.lines({ ...keys, ...unchanged }, lines, false))).toStrictEqual(
      said(diffHintsIn.lines(keys, lines, false)).filter((hint) => !left.has(hint)),
    );
  }
});

test("each place in a file that's marked as reviewed has the key that unmarks it", () => {
  const acted = { ...shown, part: nothing, file: nothing, ...hunk, mark: "Unmark" } as const;

  for (const hints of [
    diffHintsIn.fileBar({ part: undefined, more: undefined, ...shown, mark: "Unmark" }, false),
    diffHintsIn.modeBar(acted, false),
    diffHintsIn.hunkBar(acted, false),
    diffHintsIn.lines(acted, lines, false),
  ]) {
    expect(said(hints)).toContain("V: Unmark");
  }
});

test("no place in a file that can't be marked as reviewed has the key that marks it", () => {
  const acted = { part: nothing, file: nothing, ...hunk, mark: undefined };

  for (const hints of [
    diffHintsIn.fileBar({ part: undefined, more: undefined, ...shown, mark: undefined }, false),
    diffHintsIn.modeBar(acted, false),
    diffHintsIn.hunkBar(acted, false),
    diffHintsIn.lines(acted, lines, false),
  ]) {
    expect(said(hints)).not.toContain("V: Reviewed");
  }
});

test.each([
  ["commits", "←: Commit list"],
  ["pull", "←: Pull request"],
  [undefined, "←: File list"],
] as const)(
  "the key that moves focus out of a bar, with %s in the sidebar, says what that lists: %s",
  (list, hint) => {
    const acted = { part: nothing, file: nothing, ...hunk, list };

    for (const hints of [
      diffHintsIn.fileBar({ part: undefined, more: undefined, ...shown, list }, false),
      diffHintsIn.modeBar(acted, false),
      diffHintsIn.hunkBar(acted, false),
    ]) {
      expect(said(hints).filter((each) => each.startsWith("←"))).toStrictEqual([hint]);
    }
  },
);

test("the keys of a hunk's actions, and its file's, say which buttons they press", () => {
  const { modified } = hunkActions;

  const hints = diffHintsIn.hunkBar(
    { part: on(modified, "hunk"), file: on(fileActions.modified, "file"), ...hunk },
    false,
  );

  expect(hints).toStrictEqual(
    expect.arrayContaining([
      { keys: "Enter", does: "Stage Hunk", button: "hunk:stage" },
      { keys: "Backspace", does: "Discard Hunk", button: "hunk:discard" },
      { keys: "Shift+Enter", does: "Stage File", button: "file:stage" },
      { keys: "Shift+Backspace", does: "Discard File", button: "file:discard" },
    ]),
  );
});
