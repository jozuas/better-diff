import * as fc from "fast-check";
import { expect, test } from "vitest";

import { nothingHidden } from "../test/changes";
import { comparedChanges, fileGroup, hiddenSections, opened } from "../test/committed-changes";
import type { Changes, Hidden, Open, OpenFile } from "./groups";
import { listedAnew, openNow } from "./opened";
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
