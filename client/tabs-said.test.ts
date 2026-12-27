import { expect, test } from "vitest";

import { handedNote } from "../test/handed";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { listedThreads } from "./pull-threads";
import { pullCounted, tabsSaid, tabTip } from "./tabs-said";

test("the sidebar's tabs are Commits and Files, and while the branch has a pull request, that by its number, called by what that's short for, with how many threads wait for the viewer", () => {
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
  expect(tabsSaid("files", false, { number: 12, waiting: 4 })).toStrictEqual([
    commits,
    files,
    {
      tab: "pull",
      name: "#12",
      dot: false,
      count: "4",
      label: "Pull request #12, 4 waiting for you",
      told: "Pull request #12, 4 waiting for you",
    },
  ]);
});

test.each([
  [0, undefined, "Pull request #7"],
  [1, "1", "Pull request #7, 1 waiting for you"],
  [99, "99", "Pull request #7, 99 waiting for you"],
  [100, "99+", "Pull request #7, 100 waiting for you"],
])(
  "with %i threads waiting for the viewer, the pull request's tab has %j after its number, and is called %j",
  (waiting, count, label) => {
    const pull = tabsSaid("files", false, { number: 7, waiting }).at(-1);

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
    const tabs = tabsSaid(shown, unlisted, { number: 12, waiting: 0 });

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

test("the pull request's tab counts the threads that wait for the viewer, and none an agent has, none until they're read, and there's no such tab without a pull request", () => {
  const read = threadsRead({
    isOwn: true,
    threads: ["t1", "t2", "t3"].map((id) =>
      pullThread({
        id,
        isResolved: id === "t2",
        comments: [threadComment({ author: "grace" })],
      }),
    ),
  });

  const pullRequest = { number: 12 };
  const threads = { listed: listedThreads(read.threads, new Map()) };
  const notes = new Map([["t3", handedNote()]]);
  const here = { notes, answered: new Map(), seen: [] };

  expect(pullCounted({ pullRequest, read }, { ...here, notes: new Map() }, threads)).toStrictEqual({
    number: 12,
    waiting: 2,
  });
  expect(pullCounted({ pullRequest, read }, here, threads)?.waiting).toBe(1);
  expect(pullCounted({ pullRequest, read }, here)?.waiting).toBe(0);
  expect(pullCounted({ pullRequest, read: undefined }, here, threads)?.waiting).toBe(0);
  expect(pullCounted({ pullRequest: undefined, read }, here, threads)).toBeUndefined();
});
