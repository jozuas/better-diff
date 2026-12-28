import { expect, test } from "vitest";

import type { Picked } from "./comparison";
import { showingPull } from "./showing-pull";

const own = { base: "default", head: "worktree" };
const swapped = { base: "worktree", head: "default" };
const otherHead = { base: "refs/heads/release", head: "refs/heads/feature" };

// What shows the pull request, of a tab that picked that, and what it's done, in order.
function shown(picked: Picked) {
  const done: unknown[] = [];

  const shows = showingPull(picked, {
    onPick: (next) => {
      done.push(next);
    },
    onTab: (tab) => {
      done.push(tab);
    },
    onSelect: (selected) => {
      done.push(selected);
    },
  });

  return { ...shows, done };
}

test.each([
  ["as it is while that's compared, whatever its base", own, []],
  ["compared again once the two are swapped", swapped, [own]],
  [
    "compared again once another head is picked, with the base picked",
    otherHead,
    [{ base: otherHead.base, head: "worktree" }],
  ],
])("the overview shows the branch checked out, %s", (_, picked, picks) => {
  const { onOverview, done } = shown(picked);

  onOverview();

  expect(done).toStrictEqual([...picks, "commits"]);
});

test.each([
  ["what's compared as it is", own, []],
  ["another head picked as it is", otherHead, []],
  ["the two, swapped, as they were", swapped, [own]],
])("the pull request's tab shows with %s", (_, picked, picks) => {
  const { onSidebarTab, done } = shown(picked);

  onSidebarTab("pull");

  expect(done).toStrictEqual([...picks, "pull"]);
});

test("the other tabs show with the two swapped still", () => {
  const { onSidebarTab, done } = shown(swapped);

  onSidebarTab("files");
  onSidebarTab("commits");

  expect(done).toStrictEqual(["files", "commits"]);
});
