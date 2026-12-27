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
    toDraft: () => {
      done.push("draft");
    },
    toFirst: () => {
      done.push("first hunk");
    },
    abandon: () => {
      done.push("abandon");
    },
  });

  // Has the sidebar show the tab, or none, or hide it, with what moves focus to what's open in it,
  // what moves focus to its button, and what shows it.
  function show(tab: SidebarTab | undefined, hidden = false): () => void {
    return focus.addSidebar({
      tab,
      hidden,
      toOpen: (orLanding) => {
        done.push(`open in ${tab ?? "the sidebar"}${orLanding ? "" : ", if anything is"}`);
      },
      toListed: (key) => {
        done.push(`listed ${key}`);
      },
      toButton: () => {
        done.push("button");
      },
      show: () => {
        done.push("show the sidebar");
      },
    });
  }

  return { done, focus, show };
}

test.each<[SidebarTab | undefined, SidebarTab | undefined, string]>([
  ["files", undefined, "open in files"],
  ["files", "files", "open in files"],
  ["commits", "commits", "open in commits"],
  ["pull", "pull", "open in pull"],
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
  ["files", "open in files"],
  ["commits", "open in commits"],
  [undefined, "open in the sidebar, if anything is"],
])(
  "with %s showing, once the panel opens, focus moves at once to what's open in it, and with nothing open, to the tab itself, or without tabs nowhere",
  (shown, moved) => {
    const { done, focus, show } = recorded();

    show(shown);
    focus.toSidebar("openOnly");

    expect(done).toStrictEqual(["abandon", moved]);
  },
);

test.each<[SidebarTab | undefined, string]>([
  ["files", "open in files"],
  ["commits", "open in commits"],
  [undefined, "open in the sidebar"],
])(
  "with %s showing, once what focus was on is gone, it moves at once to what's open there, as an arrow moves it",
  (shown, moved) => {
    const { done, focus, show } = recorded();

    show(shown);
    focus.toSidebar("fallback");

    expect(done).toStrictEqual(["abandon", moved]);
  },
);

test.each<[SidebarTab | undefined]>([["files"], ["commits"], [undefined]])(
  "while the sidebar is hidden, with %s in it, an arrow moves focus into the diff, and focus moving on its own, as the panel opens or once what it was on is gone, moves to the sidebar's button",
  (tab) => {
    const { done, focus, show } = recorded();

    show(tab, true);
    focus.toSidebar("open");
    focus.toSidebar("openOnly");
    focus.toSidebar("fallback");

    expect(done).toStrictEqual(["abandon", "first hunk", "abandon", "button", "abandon", "button"]);
  },
);

test.each<["open" | "filter", SidebarTab, string]>([
  ["open", "files", "open in files"],
  ["open", "commits", "open in commits"],
  ["filter", "files", "filter"],
])(
  "while the sidebar is hidden, focus asked for at %s in %s moves there once the sidebar shows it, and only then",
  (place, tab, moved) => {
    const { done, focus, show } = recorded();

    show(tab, true);
    focus.toSidebar(place, tab);
    show(tab, true);

    expect(done).toStrictEqual(["abandon"]);

    show(tab);
    show(tab);

    expect(done).toStrictEqual(["abandon", moved]);
  },
);

test("while the sidebar is hidden without tabs, focus asked for in Files moves there once it shows", () => {
  const { done, focus, show } = recorded();

  show(undefined, true);
  focus.toSidebar("open", "files");
  show(undefined, false);

  expect(done).toStrictEqual(["abandon", "open in the sidebar"]);
});

test.each<["open" | "openOnly" | "fallback", string]>([
  ["open", "first hunk"],
  ["openOnly", "button"],
  ["fallback", "button"],
])(
  "focus asked for in a tab of a hidden sidebar is no longer pending once it moves on its own, %s, to %s",
  (place, moved) => {
    const { done, focus, show } = recorded();

    show("files", true);
    focus.toSidebar("open", "commits");
    focus.toSidebar(place);
    show("commits");

    expect(done).toStrictEqual(["abandon", "abandon", moved]);
  },
);

test("focus asked for as once the panel opens, in a tab that doesn't show yet, moves once it does", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("openOnly", "commits");
  show("commits");

  expect(done).toStrictEqual(["abandon", "open in commits"]);
});

test("focus moves to the filter at once while Files shows", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("filter", "files");

  expect(done).toStrictEqual(["abandon", "filter"]);
});

test("focus moves to what's being written in the pull request's tab, once that shows", () => {
  const { done, focus, show } = recorded();

  show("files");
  focus.toSidebar("draft", "pull");
  show("pull");

  expect(done).toStrictEqual(["abandon", "draft"]);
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
  ["where it last was in the pull request", "pull", ["abandon", "open in pull"]],
])("← from a file's bar moves focus back to %s", (_, shown, moved) => {
  const { done, focus, show } = recorded();

  show(shown);
  focus.toSidebarFrom(file);

  expect(done).toStrictEqual(moved);
});

test.each<[string, SidebarTab | undefined, unknown[]]>([
  ["the file's row in Files", "files", [{ row: file }]],
  ["the file's row in a sidebar without tabs", undefined, [{ row: file }]],
  ["what's selected in Commits", "commits", ["abandon", "open in commits"]],
  ["where it last was in the pull request", "pull", ["abandon", "open in pull"]],
])(
  "← from a file's bar while the sidebar is hidden shows it, and once it shows, moves focus back to %s",
  (_, shown, moved) => {
    const { done, focus, show } = recorded();

    show(shown, true);
    focus.toSidebarFrom(file);

    expect(done).toStrictEqual(["show the sidebar"]);

    show(shown);
    show(shown);

    expect(done).toStrictEqual(["show the sidebar", ...moved]);
  },
);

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

test("← in a thread in the diff moves focus to its row in the sidebar while that lists threads, showing the sidebar first while it's hidden", () => {
  const { done, focus, show } = recorded();

  show("pull");

  expect(focus.toListed("thread:t1")).toBe(true);
  expect(done).toStrictEqual(["abandon", "listed thread:t1"]);

  show("pull", true);

  expect(focus.toListed("thread:t2")).toBe(true);
  expect(done.slice(2)).toStrictEqual(["show the sidebar"]);

  show("pull");

  expect(done.slice(3)).toStrictEqual(["abandon", "listed thread:t2"]);
});

test.each<[SidebarTab | undefined]>([["files"], ["commits"], [undefined]])(
  "with %s showing, the sidebar has no row of a thread for focus to move to",
  (tab) => {
    const { done, focus, show } = recorded();

    expect(focus.toListed("thread:t1")).toBe(false);

    show(tab);

    expect(focus.toListed("thread:t1")).toBe(false);
    expect(done).toStrictEqual([]);
  },
);
