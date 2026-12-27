import { expect, test } from "vitest";

import { readCompared } from "../test/compared";
import type { Hidden, Open } from "./groups";
import { selectionNow } from "./kept-selection";

const hidden: Hidden = { filter: "", collapsed: [] };
const { nothing } = { nothing: undefined };

// What's compared of the worktree with nothing uncommitted, at the commit HEAD moved to, and the worktree
// as seen before that, with something uncommitted.
const committedAll = readCompared({
  changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
});

const beforeCommitting = { head: "bbbb2222", uncommitted: true };

test.each<[string, Open | undefined, Hidden, Open | undefined]>([
  [
    "the file that was open, though the sidebar hides it",
    { group: "modified", path: "both" },
    { filter: "login", collapsed: ["committed"] },
    { group: "committed", path: "both" },
  ],
  [
    "all of the committed files, as all of a group was",
    { group: "staged" },
    hidden,
    { group: "committed" },
  ],
  [
    "the first committed file, where they don't list what was open",
    { group: "untracked", path: "gone" },
    hidden,
    { group: "committed", path: "src/Login.ts" },
  ],
  [
    "the first committed file the filter leaves, where nothing was",
    nothing,
    { filter: "bo", collapsed: [] },
    { group: "committed", path: "both" },
  ],
  [
    "nothing, while the sidebar hides them all, where nothing was",
    nothing,
    { filter: "", collapsed: ["committed"] },
    nothing,
  ],
])(
  "once HEAD moves and leaves nothing uncommitted while the uncommitted changes are selected, where the branch has commits, COMMITS's heading is selected in their place, with %s open",
  (_, last, hiding, open) => {
    expect(selectionNow(committedAll, "uncommitted", beforeCommitting, hiding, last)).toStrictEqual(
      {
        selected: "uncommitted",
        keep: "commits",
        seen: { head: "aaaa1111", uncommitted: false },
        opens: { open },
      },
    );
  },
);
