import { expect, test } from "vitest";

import { readCompared } from "../test/compared";
import type { Hidden } from "./groups";
import { heldStill, selectionNow } from "./kept-selection";

const hidden: Hidden = { filter: "", collapsed: [] };

// Nothing uncommitted, at the commit HEAD moved to, from where the worktree was seen with something.
const committedAll = readCompared({
  changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
});

const before = { head: "bbbb2222", uncommitted: true };

test("while focus is in the box of what's being written, nothing's selected or opened in place of what shows it, until it's let go of", () => {
  const now = selectionNow(committedAll, "uncommitted", before, hidden);
  const still = heldStill(now, true);

  expect(now.opens).toBeDefined();
  expect(still).toStrictEqual({
    selected: "uncommitted",
    keep: undefined,
    seen: undefined,
    opens: undefined,
  });
  expect(selectionNow(committedAll, still.selected, before, hidden)).toStrictEqual(now);
  expect(heldStill(now, false)).toBe(now);
});

test("while focus is in the box, the worktree's seen, and what's selected kept, as ever where nothing's to open", () => {
  const { nothing } = { nothing: undefined };
  const starts = selectionNow(readCompared(), nothing, nothing, hidden);

  expect(starts.seen).toBeDefined();
  expect(heldStill(starts, true)).toBe(starts);
});
