import { expect, test } from "vitest";

import { landingIn, tabFocus } from "./tab-focus";
import type { SidebarTab } from "./tab-state";

const file = { group: "modified", path: "a.txt" } as const;

// Where keys moved focus, in order, in the sidebar's tabs.
function recorded() {
  const done: unknown[] = [];

  const focus = tabFocus({
    toFilter: () => {
      done.push("filter");
    },
    toRow: (row) => {
      done.push({ row });
    },
    abandon: () => {
      done.push("abandon");
    },
  });

  // Has the sidebar show the tab, or none, with what moves focus to what's open in it.
  function show(tab: SidebarTab | undefined): () => void {
    return focus.addSidebar({
      tab,
      toOpen: (orFilter) => {
        done.push(`open in ${tab ?? "the sidebar"}${orFilter ? "" : ", if anything is"}`);
      },
    });
  }

  return { done, focus, show };
}

test.each<[SidebarTab | undefined, SidebarTab | undefined, string]>([
  ["files", undefined, "open in files"],
  ["files", "files", "open in files"],
  ["commits", "commits", "open in commits"],
  [undefined, "files", "open in the sidebar"],
])(
  "with %s showing, focus moves at once to what's open in %s, giving up moving it into the diff",
  (shown, asked, moved) => {
    const { done, focus, show } = recorded();

    show(shown);
    focus.toSidebar("open", asked);

    expect(done).toStrictEqual(["abandon", moved]);
  },
);

test.each<[SidebarTab | undefined, string]>([
  ["files", "open in files, if anything is"],
  ["commits", "open in commits, if anything is"],
  [undefined, "open in the sidebar, if anything is"],
])(
  "with %s showing, focus moves at once only to what's open in it, if anything is, as once the panel opens",
  (shown, moved) => {
    const { done, focus, show } = recorded();

    show(shown);
    focus.toSidebar("openOnly");

    expect(done).toStrictEqual(["abandon", moved]);
  },
);

test("focus moves only to what's open in a tab that doesn't show yet once it does, if anything is", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("openOnly", "commits");
  show("commits");

  expect(done).toStrictEqual(["abandon", "open in commits, if anything is"]);
});

test("focus moves to the filter at once while Files shows", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("filter", "files");

  expect(done).toStrictEqual(["abandon", "filter"]);
});

test("focus moves to what's open in a tab that doesn't show yet once it does, and only then", () => {
  const { done, focus, show } = recorded();
  const hide = show("files");

  focus.toSidebar("open", "commits");

  expect(done).toStrictEqual(["abandon"]);

  hide();
  show("commits");

  expect(done).toStrictEqual(["abandon", "open in commits"]);

  show("commits");

  expect(done).toStrictEqual(["abandon", "open in commits"]);
});

test("focus moves to the filter once Files shows, as `/` asks from Commits", () => {
  const { done, focus, show } = recorded();

  show("commits");
  focus.toSidebar("filter", "files");
  show("files");

  expect(done).toStrictEqual(["abandon", "filter"]);
});

test("focus asked for in a tab that doesn't show yet goes to the latest place asked for, and not to another tab that shows", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("open", "commits");
  focus.toSidebar("filter", "commits");
  show("files");
  focus.toSidebar("open", "commits");
  show("commits");

  expect(done).toStrictEqual(["abandon", "abandon", "abandon", "open in commits"]);
});

test("focus asked for in a tab that doesn't show yet is no longer pending once it moves elsewhere in a tab that shows", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("open", "commits");
  focus.toSidebar("open");
  show("commits");

  expect(done).toStrictEqual(["abandon", "abandon", "open in files"]);
});

test("focus moves nowhere in a sidebar that shows nothing, as once it's gone", () => {
  const { done, focus, show } = recorded();

  show("files")();
  focus.toSidebar("open");
  focus.toSidebar("filter", "files");

  expect(done).toStrictEqual(["abandon", "abandon"]);
});

test("a sidebar gone after another shows leaves the other showing", () => {
  const { done, focus, show } = recorded();
  const hide = show("files");

  show("commits");
  hide();
  focus.toSidebar("open");

  expect(done).toStrictEqual(["abandon", "open in commits"]);
});

test.each<[string, SidebarTab | undefined, unknown[]]>([
  ["the file's row in Files", "files", [{ row: file }]],
  ["the file's row in a sidebar without tabs", undefined, [{ row: file }]],
  ["what's selected in Commits", "commits", ["abandon", "open in commits"]],
])("← from a file's bar moves focus back to %s", (_, shown, moved) => {
  const { done, focus, show } = recorded();

  show(shown);
  focus.toSidebarFrom(file);

  expect(done).toStrictEqual(moved);
});

test("← from a file's bar moves focus to its row while no sidebar shows", () => {
  const { done, focus } = recorded();

  focus.toSidebarFrom(file);

  expect(done).toStrictEqual([{ row: file }]);
});

// Where focus moved, in order, as it lands in the sidebar's tab that shows.
function landed(tab: SidebarTab | undefined): unknown[] {
  const done: unknown[] = [];

  const landing = landingIn(
    tab,
    {
      toStop: (stop) => {
        done.push({ stop });
      },
      toFilter: () => {
        done.push("filter");
      },
    },
    () => {
      done.push("tab");
    },
  );

  landing.toStop({ group: "modified", path: "a.txt" });
  landing.toFilter();

  return done;
}

test.each(["files", "commits"] as const)(
  "with nothing to take focus in %s, it lands on the tab itself, rather than in the filter, and on a row or heading as before",
  (tab) => {
    expect(landed(tab)).toStrictEqual([{ stop: { group: "modified", path: "a.txt" } }, "tab"]);
  },
);

test("with nothing to take focus in a sidebar without tabs, it lands in the filter, as before", () => {
  const [none]: SidebarTab[] = [];

  expect(landed(none)).toStrictEqual([{ stop: { group: "modified", path: "a.txt" } }, "filter"]);
});
