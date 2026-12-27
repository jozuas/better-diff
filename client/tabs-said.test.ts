import { expect, test } from "vitest";

import { pullThread } from "../test/pull-threads";
import { listedThreads } from "./pull-threads";
import { pullCounted, tabsSaid, tabTip } from "./tabs-said";

test("the sidebar's tabs are Commits and Files, and while the branch has a pull request, that by its number, called by what that's short for, with how many threads are unresolved", () => {
  const [commits, files, ...others] = tabsSaid("files", false);

  expect([commits, files]).toStrictEqual([
    {
      tab: "commits",
      name: "Commits",
      dot: false,
      count: undefined,
      label: "Commits",
      told: undefined,
    },
    { tab: "files", name: "Files", dot: false, count: undefined, label: "Files", told: undefined },
  ]);
  expect(others).toStrictEqual([]);
  expect(tabsSaid("files", false, { number: 12, unresolved: 4 })).toStrictEqual([
    commits,
    files,
    {
      tab: "pull",
      name: "#12",
      dot: false,
      count: "4",
      label: "Pull request #12, 4 unresolved",
      told: "Pull request #12, 4 unresolved",
    },
  ]);
});

test.each([
  [0, undefined, "Pull request #7"],
  [1, "1", "Pull request #7, 1 unresolved"],
  [99, "99", "Pull request #7, 99 unresolved"],
  [100, "99+", "Pull request #7, 100 unresolved"],
])(
  "with %i threads unresolved, the pull request's tab has %j after its number, and is called %j",
  (unresolved, count, label) => {
    const pull = tabsSaid("files", false, { number: 7, unresolved }).at(-1);

    expect([pull?.count, pull?.label]).toStrictEqual([count, label]);
  },
);

test.each([
  ["files", true, true],
  ["pull", true, true],
  ["commits", true, false],
  ["files", false, false],
] as const)(
  "while %s shows, and Files doesn't list some uncommitted changes: %s, Commits alone may have a dot, and tell what it's for: %s",
  (shown, unlisted, dot) => {
    const tabs = tabsSaid(shown, unlisted, { number: 12, unresolved: 0 });

    expect(tabs.map((each) => each.dot)).toStrictEqual([dot, false, false]);
    expect(tabs[0]?.label === "Commits, uncommitted changes").toBe(dot);
    expect(tabs[0]?.told === "Uncommitted changes").toBe(dot);
  },
);

test.each([
  ["C", undefined, "C"],
  [undefined, undefined, undefined],
  ["C", "Uncommitted changes", "C · Uncommitted changes"],
  [undefined, "Uncommitted changes", "Uncommitted changes"],
])(
  "a tab that doesn't show, shown by %j, and telling %j, has %j show once the pointer rests on it",
  (key, told, tip) => {
    expect(tabTip(key, told, false)).toBe(tip);
  },
);

test("the tab that shows has nothing show once the pointer rests on it, so its key doesn't cover what it lists", () => {
  expect(tabTip("C", undefined, true)).toBeUndefined();
  expect(tabTip("P", "Pull request #12", true)).toBeUndefined();
});

test("the pull request's tab counts the threads that aren't resolved, none until they're read, and there's no such tab without a pull request", () => {
  const listed = listedThreads(
    [
      pullThread({ id: "t1" }),
      pullThread({ id: "t2", isResolved: true }),
      pullThread({ id: "t3" }),
    ],
    new Map(),
  );

  expect(pullCounted({ number: 12 }, { listed })).toStrictEqual({ number: 12, unresolved: 2 });
  expect(pullCounted({ number: 12 })).toStrictEqual({ number: 12, unresolved: 0 });
  expect(pullCounted(undefined, { listed })).toBeUndefined();
});
