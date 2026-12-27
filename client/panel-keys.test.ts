import { expect, test } from "vitest";

import type { Open } from "./groups";
import { openCommand, panelCommand, toOpenFile } from "./panel-keys";
import type { FindTargets } from "./panel-keys";
import type { Picking } from "./picker";
import type { SelectedIn, SidebarTab } from "./tab-state";

// What a command anywhere in the panel did, with the find bar open or closed, something to compare
// or nothing, the sidebar with tabs or without, and comments and threads to move to or none: each
// thing it asked for, in order.
function targets(open: boolean, comparable = true, tabbed = true, pending = true) {
  const done: string[] = [];

  const find: FindTargets = {
    open: () => {
      done.push("open find");
    },
    isOpen: () => open,
    step: (by) => {
      done.push(`step ${String(by)}`);
    },
  };

  return {
    done,
    targets: {
      focus: {
        toSidebar: (place: string, tab?: SidebarTab) => {
          done.push(`${place} in ${tab ?? "the tab shown"}`);
        },
        toGroup: (...into: unknown[]) => {
          done.push(`into ${JSON.stringify(into)}`);
        },
        abandon: () => {
          done.push("move focus nowhere else");
        },
      },
      sidebar: {
        show: (tab: SidebarTab) => {
          done.push(`show ${tab}`);

          return tabbed || tab === "files";
        },
        toggle: () => {
          done.push("toggle the sidebar");
        },
        step: (by: 1 | -1, onSelected: (commit: SelectedIn) => void) => {
          done.push(`commit ${String(by)}`);

          if (tabbed) {
            onSelected({ group: "commits", hash: "a1b2c3d" });
          }

          return tabbed;
        },
      },
      find,
      compare: {
        pick: (picking: Picking) => {
          done.push(`pick ${picking}`);

          return comparable;
        },
        swap: () => {
          done.push("swap");

          return comparable;
        },
      },
      review: {
        open: () => {
          done.push("open the review");

          return pending;
        },
        restore: () => {
          done.push("restore the review sent");

          return pending;
        },
        step: (by: 1 | -1) => {
          done.push(`comment ${String(by)}`);

          return pending;
        },
        stepThread: (by: 1 | -1) => {
          done.push(`thread ${String(by)}`);

          return pending;
        },
        sendThreads: () => {
          done.push("send the threads");

          return pending;
        },
      },
    },
  };
}

test("`/` anywhere in the panel shows Files, and moves focus to the filter, with tabs or without", () => {
  const tabbed = targets(false);
  const untabbed = targets(false, true, false);

  expect([panelCommand("filter", tabbed.targets), tabbed.done]).toStrictEqual([
    true,
    ["show files", "filter in files"],
  ]);
  expect([panelCommand("filter", untabbed.targets), untabbed.done]).toStrictEqual([
    true,
    ["show files", "filter in files"],
  ]);
});

test("the keys F and C anywhere in the panel show Files and Commits, with focus in what's open or selected there", () => {
  const { done, targets: panel } = targets(false);

  expect([panelCommand("files", panel), panelCommand("commits", panel)]).toStrictEqual([
    true,
    true,
  ]);
  expect(done).toStrictEqual(["show files", "open in files", "show commits", "open in commits"]);
});

test("the key P anywhere in the panel shows the pull request, with focus where it last was there, and without a pull request, does nothing, and the page hears it", () => {
  const shown = targets(false);
  const without = targets(false, true, false);

  expect([panelCommand("pull", shown.targets), shown.done]).toStrictEqual([
    true,
    ["show pull", "open in pull"],
  ]);
  expect([panelCommand("pull", without.targets), without.done]).toStrictEqual([
    false,
    ["show pull"],
  ]);
});

test("without the sidebar's tabs, F moves focus to what's open, and C does nothing, and the page hears it", () => {
  const { done, targets: panel } = targets(false, true, false);

  expect([panelCommand("files", panel), panelCommand("commits", panel)]).toStrictEqual([
    true,
    false,
  ]);
  expect(done).toStrictEqual(["show files", "open in files", "show commits"]);
});

test.each([true, false])(
  "the key S anywhere in the panel hides the sidebar, or shows it again, and moves focus nowhere, with tabs or without (tabs: %s)",
  (tabbed) => {
    const { done, targets: panel } = targets(false, true, tabbed);

    expect([panelCommand("sidebar", panel), done]).toStrictEqual([true, ["toggle the sidebar"]]);
  },
);

test.each([
  ["olderCommit", "[", 1],
  ["newerCommit", "]", -1],
] as const)(
  "%s, by the key %s, goes to the commit, with focus in its diffs once they show, though what had it goes meanwhile",
  (command, _, step) => {
    const { done, targets: panel } = targets(false);

    expect(panelCommand(command, panel)).toBe(true);
    expect(done).toStrictEqual([
      `commit ${step}`,
      'into ["committed",{"group":"commits","hash":"a1b2c3d"},true]',
    ]);
  },
);

test("[ and ] do nothing without commits, and the page hears them", () => {
  const { done, targets: panel } = targets(false, true, false);

  expect([panelCommand("olderCommit", panel), panelCommand("newerCommit", panel)]).toStrictEqual([
    false,
    false,
  ]);
  expect(done).toStrictEqual(["commit 1", "commit -1"]);
});

test("⌘F anywhere in the panel opens the find bar, open or not", () => {
  const closed = targets(false);
  const open = targets(true);

  expect([panelCommand("find", closed.targets), closed.done]).toStrictEqual([true, ["open find"]]);
  expect([panelCommand("find", open.targets), open.done]).toStrictEqual([true, ["open find"]]);
});

test("⌘G and ⇧⌘G anywhere in the panel move to the next match and the one before while the find bar is open", () => {
  const { done, targets: panel } = targets(true);

  expect([panelCommand("findNext", panel), panelCommand("findPrevious", panel)]).toStrictEqual([
    true,
    true,
  ]);
  expect(done).toStrictEqual(["step 1", "step -1"]);
});

test("⌘G and ⇧⌘G do nothing while the find bar is closed, and the page hears them", () => {
  const { done, targets: panel } = targets(false);

  expect([panelCommand("findNext", panel), panelCommand("findPrevious", panel)]).toStrictEqual([
    false,
    false,
  ]);
  expect(done).toStrictEqual([]);
});

test.each<[string, Open | undefined, boolean, unknown[]]>([
  [
    "the open file's row",
    { group: "modified", path: "a" },
    true,
    [{ stop: { group: "modified", path: "a" } }],
  ],
  [
    "the open file's row, though focus isn't to move to the filter",
    { group: "modified", path: "a" },
    false,
    [{ stop: { group: "modified", path: "a" } }],
  ],
  [
    "the row of the file the files selected reach",
    { group: "staged", paths: ["a", "b"] },
    true,
    [{ stop: { group: "staged", path: "b" } }],
  ],
  ["the open group's heading", { group: "untracked" }, true, [{ stop: { group: "untracked" } }]],
  ["the filter, with nothing open", undefined, true, ["filter"]],
  ["nowhere, with nothing open, as once the panel opens", undefined, false, []],
])("what's open in Files is %s", (_, open, orFilter, moved) => {
  const done: unknown[] = [];

  toOpenFile(
    open,
    {
      toStop: (stop) => {
        done.push({ stop });
      },
      toFilter: () => {
        done.push("filter");
      },
    },
    orFilter,
  );

  expect(done).toStrictEqual(moved);
});

test("an arrow with focus nowhere in the panel moves it to what's open in the sidebar's tab that shows", () => {
  const done: unknown[] = [];

  expect(
    openCommand({
      toSidebar: (place, tab) => {
        done.push([place, tab]);
      },
    }),
  ).toBe(true);
  expect(done).toStrictEqual([["open", undefined]]);
});

test("the keys B and H anywhere in the panel open the base's picker and the head's, and show Commits, which has the bar they open under, and R swaps the two", () => {
  const { done, targets: panel } = targets(false);

  expect([
    panelCommand("base", panel),
    panelCommand("head", panel),
    panelCommand("swap", panel),
  ]).toStrictEqual([true, true, true]);
  expect(done).toStrictEqual(["pick base", "show commits", "pick head", "show commits", "swap"]);
});

test("the keys B, H and R do nothing while there's nothing to compare, nor show Commits, and the page hears them", () => {
  const { done, targets: panel } = targets(false, false);

  expect([
    panelCommand("base", panel),
    panelCommand("head", panel),
    panelCommand("swap", panel),
  ]).toStrictEqual([false, false, false]);
  expect(done).toStrictEqual(["pick base", "pick head", "swap"]);
});

test.each<[boolean, string[]]>([
  [true, ["open the review", "move focus nowhere else"]],
  [false, ["open the review"]],
])(
  "the key A anywhere in the panel opens the review, which then has focus, and with no comment pending does nothing, and the page hears it (pending: %s)",
  (pending, does) => {
    const { done, targets: panel } = targets(false, true, true, pending);

    expect([panelCommand("review", panel), done]).toStrictEqual([pending, does]);
  },
);

test.each([true, false])(
  "the key U anywhere in the panel restores the review sent, and with none to restore does nothing, and the page hears it (one to restore: %s)",
  (sent) => {
    const { done, targets: panel } = targets(false, true, true, sent);

    expect(panelCommand("restore", panel)).toBe(sent);
    expect(done).toStrictEqual(["restore the review sent"]);
  },
);

test.each([true, false])(
  "the keys N and Shift+N anywhere in the panel move to the next comment pending and the one before, and with none to move to do nothing, and the page hears them (one to move to: %s)",
  (pending) => {
    const { done, targets: panel } = targets(false, true, true, pending);

    expect([
      panelCommand("nextComment", panel),
      panelCommand("previousComment", panel),
    ]).toStrictEqual([pending, pending]);
    expect(done).toStrictEqual(["comment 1", "comment -1"]);
  },
);

test.each([true, false])(
  "the keys T and Shift+T anywhere in the panel move to the next unresolved thread and the one before, and with none to move to do nothing, and the page hears them (one to move to: %s)",
  (unresolved) => {
    const { done, targets: panel } = targets(false, true, true, unresolved);

    expect([
      panelCommand("nextThread", panel),
      panelCommand("previousThread", panel),
    ]).toStrictEqual([unresolved, unresolved]);
    expect(done).toStrictEqual(["thread 1", "thread -1"]);
  },
);

test.each([true, false])(
  "the key Shift+G anywhere in the panel sends the unresolved threads, and with none to send does nothing, and the page hears it (some to send: %s)",
  (unresolved) => {
    const { done, targets: panel } = targets(false, true, true, unresolved);

    expect(panelCommand("sendThreads", panel)).toBe(unresolved);
    expect(done).toStrictEqual(["send the threads"]);
  },
);
