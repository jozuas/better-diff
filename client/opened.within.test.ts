import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  comparedChanges,
  fileGroup,
  hiddenSections,
  opened,
  selectable,
} from "../test/committed-changes";
import { readCompared } from "../test/compared";
import { filePath } from "../test/file-names";
import type { Open } from "./groups";
import { selecting, showing } from "./kept-selection";
import { openNow } from "./opened";
import type { ListedOf } from "./opened";
import type { Selected } from "./tab-state";

const nothingHidden = { filter: "", collapsed: [] };

// What a tab that has listed no changes yet has listed.
const [unlisted]: ListedOf[] = [];

// What's open, of what was to be, as what's selected in Commits lists it, while the changes aren't
// listed anew.
function openWithin(open: Open | undefined, selected: Selected | undefined): Open | undefined {
  return openNow(open, unlisted, unlisted, { hidden: nothingHidden, opens: undefined, selected });
}

const anyOpen = fc.option(opened, { nil: undefined });
const anySelected = fc.option(selectable, { nil: undefined });

// Whether what's open is of what's selected in Commits: of the uncommitted changes, nothing or
// something in the worktree's groups, and of anything else, something in the committed files.
function within(open: Open | undefined, selected: Selected): boolean {
  return selected === "uncommitted" ? open?.group !== "committed" : open?.group === "committed";
}

test("what's open is of what's selected in Commits, whatever was to be open", () => {
  fc.assert(
    fc.property(anyOpen, selectable, (open, selected) => {
      expect(within(openWithin(open, selected), selected)).toBe(true);
    }),
  );
});

test("what's open stays as it is once it's of what's selected in Commits", () => {
  fc.assert(
    fc.property(anyOpen, anySelected, (open, selected) => {
      const now = openWithin(open, selected);

      expect(openWithin(now, selected)).toBe(now);
    }),
  );
});

// What's open, with something selected in Commits that it's of, or nothing selected yet.
const openOfSelected: fc.Arbitrary<[Open | undefined, Selected?]> = fc.oneof(
  fc.tuple(anyOpen),
  fc.tuple(
    fc.option(
      opened.filter(({ group }) => group !== "committed"),
      { nil: undefined },
    ),
    fc.constant<Selected>("uncommitted"),
  ),
  fc.tuple(
    opened.filter(({ group }) => group === "committed"),
    selectable.filter((selected) => selected !== "uncommitted"),
  ),
);

test("what's open of what's selected in Commits stays open, the same, and so does anything until something's selected", () => {
  fc.assert(
    fc.property(openOfSelected, ([open, selected]) => {
      expect(openWithin(open, selected)).toBe(open);
    }),
  );
});

test("with something committed selected and nothing of it open, all of it opens, in the one view", () => {
  const view = openWithin(undefined, "commits");

  expect(view).toStrictEqual({ group: "committed" });
  expect(openWithin({ group: "modified", path: "a" }, "newOnBase")).toBe(view);
  expect(openWithin({ group: "staged" }, { group: "commits", hash: "a1b2c3d" })).toBe(view);
});

test("with the uncommitted changes selected, nothing's open in place of committed files", () => {
  expect(openWithin({ group: "committed", path: "a" }, "uncommitted")).toBeUndefined();
  expect(openWithin({ group: "committed" }, "uncommitted")).toBeUndefined();
  expect(openWithin(undefined, "uncommitted")).toBeUndefined();
});

// The changes a tab listed, of some base and head.
const listedOf: fc.Arbitrary<ListedOf> = fc.record({
  changes: comparedChanges,
  compared: fc.constantFrom("main...", "other..."),
});

test("however the panel comes to show it, what's open is of what's selected in Commits", () => {
  fc.assert(
    fc.property(
      anyOpen,
      fc.option(listedOf, { nil: undefined }),
      fc.option(listedOf, { nil: undefined }),
      hiddenSections,
      fc.option(fc.record({ open: anyOpen }), { nil: undefined }),
      selectable,
      (open, listed, next, hidden, opens, selected) => {
        expect(within(openNow(open, listed, next, { hidden, opens, selected }), selected)).toBe(
          true,
        );
      },
    ),
  );
});

const a: Open = { group: "committed", path: "a" };
const m: Open = { group: "modified", path: "m" };

// The changes of a clean worktree whose branch's commits change the files at the paths.
function committed(...paths: string[]): ListedOf {
  return {
    changes: { modified: [], untracked: [], staged: [], committed: paths },
    compared: "main...",
  };
}

test("what's open stays as it is until the changes are listed anew, moves on once they are, and is what's to open in place of either", () => {
  const shown = { hidden: nothingHidden, opens: undefined, selected: "commits" } as const;

  expect(openNow(a, committed("a"), undefined, shown)).toBe(a);
  expect(openNow(a, committed("a", "b"), committed("b"), shown)).toStrictEqual({
    group: "committed",
    path: "b",
  });
  expect(openNow(a, committed("a", "b"), committed("b"), { ...shown, opens: { open: a } })).toBe(a);
  expect(openNow(a, committed("a"), undefined, { ...shown, opens: { open: undefined } })).toBe(
    openWithin(undefined, "commits"),
  );
});

test("once the last committed file leaves, or another base or head has none, all the committed files stay open, rather than nothing", () => {
  const shown = { hidden: nothingHidden, opens: undefined, selected: "commits" } as const;
  const view = { group: "committed" };

  expect(openNow(a, committed("a"), committed(), shown)).toStrictEqual(view);
  expect(openNow(a, committed("a"), { ...committed(), compared: "other..." }, shown)).toStrictEqual(
    view,
  );
  expect(openNow(m, undefined, committed(), shown)).toStrictEqual(view);
});

test("what's open is left as it is until something's selected in Commits", () => {
  const shown = { hidden: nothingHidden, opens: undefined, selected: undefined };

  expect(openNow(a, undefined, undefined, shown)).toBe(a);
  expect(openNow(undefined, undefined, undefined, shown)).toBeUndefined();
});

// What was open in the uncommitted changes as something else was selected, as the panel holds it:
// nothing, or something of theirs.
const anyHeld = fc.option(
  opened.filter(({ group }) => group !== "committed"),
  { nil: undefined },
);

// A file opened from its group.
const openedFile = fc.record({ group: fileGroup, path: filePath }, { noNullPrototype: true });

test("selecting in Commits, and showing a file, open what's of what they select", () => {
  fc.assert(
    fc.property(
      anySelected,
      anyOpen,
      anyHeld,
      selectable,
      openedFile,
      hiddenSections,
      (selected, open, held, next, file, hidden) => {
        const now = { selected, open, held };
        const picked = selecting(now, next, readCompared(), hidden);
        const shown = showing(now, file);

        expect(openWithin(picked?.open, picked?.selected)).toBe(picked?.open);
        expect(openWithin(shown.open, shown.selected)).toBe(shown.open);
      },
    ),
  );
});
