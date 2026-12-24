import * as fc from "fast-check";
import { expect, test } from "vitest";

import { nothingHidden } from "../test/changes";
import {
  comparedChanges,
  fileGroup,
  hiddenSections,
  opened,
  selectable,
} from "../test/committed-changes";
import type { Changes, Hidden, Open, OpenFile } from "./groups";
import { listedAnew, openInView, openNow } from "./opened";
import type { ListedOf } from "./opened";

// The changes of a clean worktree whose branch's commits change the files at the paths.
function committed(...paths: string[]): Changes {
  return { modified: [], untracked: [], staged: [], committed: paths };
}

const main = "refs/heads/main...";
const other = "refs/heads/other...";

// What a tab that has listed no changes yet has listed.
const [nothing]: ListedOf[] = [];

// What's open once the changes are listed anew, until something's selected in Commits.
function openedAfter(
  open: Open | undefined,
  listed: ListedOf | undefined,
  next: ListedOf,
  hidden: Hidden,
): Open | undefined {
  return openNow(open, listed, next, { hidden, opens: undefined, selected: undefined });
}

test("changes are listed anew once they're other changes than those listed before, of what the tab compares then", () => {
  const changes = committed("a");

  expect(listedAnew(changes, main, nothing)).toStrictEqual({ changes, compared: main });
  expect(listedAnew(changes, other, { changes: committed("a"), compared: main })).toStrictEqual({
    changes,
    compared: other,
  });
  expect(listedAnew(changes, main, { changes: committed("a"), compared: main })?.changes).toBe(
    changes,
  );
});

test("no changes are listed anew until some are listed, nor while they're those listed before, whatever the tab compares", () => {
  const changes = committed("a");

  expect([
    listedAnew(undefined, main, nothing),
    listedAnew(undefined, main, { changes, compared: main }),
    listedAnew(changes, main, { changes, compared: main }),
    listedAnew(changes, other, { changes, compared: main }),
  ]).toStrictEqual([undefined, undefined, undefined, undefined]);
});

const b: OpenFile = { group: "committed", path: "b" };

test("once the changes are first listed, what the tab showed stays open while its group still lists it, and else the first file the sidebar lists opens", () => {
  expect(
    openedAfter(b, nothing, { changes: committed("a", "b"), compared: main }, nothingHidden),
  ).toBe(b);
  expect(
    openedAfter(b, nothing, { changes: committed("a", "c"), compared: main }, nothingHidden),
  ).toStrictEqual({ group: "committed", path: "a" });
});

test("once the changes of the same base and head are listed anew, the open file stays open while its group lists it, and else the view moves on to the next file", () => {
  const listed = { changes: committed("a", "b", "c"), compared: main };

  expect(
    openedAfter(b, listed, { changes: committed("a", "b", "c"), compared: main }, nothingHidden),
  ).toBe(b);
  expect(
    openedAfter(b, listed, { changes: committed("a", "c"), compared: main }, nothingHidden),
  ).toStrictEqual({ group: "committed", path: "c" });
  expect(
    openedAfter(undefined, listed, { changes: committed("a", "c"), compared: main }, nothingHidden),
  ).toBeUndefined();
});

test("once the changes of another base or head are listed, the first file the sidebar lists opens, though the open file is listed still", () => {
  const listed = { changes: committed("a", "b", "c"), compared: main };

  expect(
    openedAfter(b, listed, { changes: committed("a", "b", "c"), compared: other }, nothingHidden),
  ).toStrictEqual({ group: "committed", path: "a" });
  expect(
    openedAfter(
      b,
      listed,
      { changes: committed("a", "b"), compared: other },
      {
        filter: "",
        collapsed: ["committed"],
      },
    ),
  ).toBeUndefined();
});

test("whatever was open, changes listed of another base or head open what they would in a new tab", () => {
  fc.assert(
    fc.property(
      fc.option(opened, { nil: undefined }),
      comparedChanges,
      comparedChanges,
      hiddenSections,
      (open, before, after, hidden) => {
        expect(
          openedAfter(
            open,
            { changes: before, compared: main },
            { changes: after, compared: other },
            hidden,
          ),
        ).toStrictEqual(
          openedAfter(undefined, nothing, { changes: after, compared: other }, hidden),
        );
      },
    ),
  );
});

// The changes a tab listed before, of the same base and head, if it listed any.
const listedBefore = fc.option(
  comparedChanges.map((changes) => ({ changes, compared: main })),
  { nil: undefined },
);

test("an open group stays open as the changes of the same base and head are listed anew, or first listed", () => {
  fc.assert(
    fc.property(
      fileGroup.map((group) => ({ group })),
      listedBefore,
      comparedChanges,
      hiddenSections,
      (open, listed, after, hidden) => {
        expect(openedAfter(open, listed, { changes: after, compared: main }, hidden)).toBe(open);
      },
    ),
  );
});

const all: Open = { group: "committed" };

// What a view that has shown nothing yet showed.
const [unopened]: Open[] = [];

const atCommit = { group: "commits", hash: "a1b2c3d" } as const;

test("once a commit is selected, the view shows the file it showed until the commit's files are read, rather than all of those of what was selected before, and then all the commit's", () => {
  const reading = { committed: { selected: "commits" }, selected: atCommit } as const;
  const read = { committed: { selected: { ...atCommit } }, selected: atCommit };

  expect(openInView(all, reading, b)).toBe(b);
  expect(openInView(all, reading, unopened)).toBeUndefined();
  expect(openInView(all, read, b)).toBe(all);
});

test("the view shows what's open once the committed files read are those of what's selected, whatever it showed before", () => {
  fc.assert(
    fc.property(
      opened,
      fc.option(opened, { nil: undefined }),
      selectable,
      (open, was, selected) => {
        expect(openInView(open, { committed: { selected }, selected }, was)).toBe(open);
      },
    ),
  );
});

test("the view shows a file or group of the uncommitted changes that opens at once, and nothing once nothing's open, whatever committed files are read", () => {
  const uncommitted = opened.filter(({ group }) => group !== "committed");

  fc.assert(
    fc.property(uncommitted, opened, selectable, (open, was, selected) => {
      const shown = { committed: { selected }, selected: "uncommitted" } as const;

      expect(openInView(open, shown, was)).toBe(open);
      expect(openInView(undefined, shown, was)).toBeUndefined();
    }),
  );
});

test("the view shows what's open where no committed files are read, as before the comparison is", () => {
  expect(openInView(all, { committed: undefined, selected: atCommit }, b)).toBe(all);
});
