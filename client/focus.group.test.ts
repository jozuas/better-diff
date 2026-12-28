import * as fc from "fast-check";
import { expect, test } from "vitest";

import { places, recorded, shown } from "../test/keyboard-focus";
import { fileBar } from "./focus";
import type { BarAt, KeyboardFocus } from "./focus";

// What moving focus into a group's view with bars at the places does: moves focus to its first
// file's first hunk, or that file's bar if it shows none of its hunks, and shows it.
function entered(added: readonly BarAt[]): string[] {
  const first = Math.min(...added.map(([file]) => file));
  const bars = added.flatMap(([file, bar]) => (file === first ? [bar] : []));
  const hunks = bars.filter((bar) => bar >= 0);

  if (hunks.length > 0) {
    return shown([first, Math.min(...hunks)]);
  }

  return bars.includes(fileBar) ? shown([first, fileBar]) : [];
}

test("→ on a group's expanded heading moves focus to the first hunk its view shows of its first file, or that file's bar if it shows none of its hunks, and shows it: at once while the view shows, or else once it does", () => {
  fc.assert(
    fc.property(places, (added) => {
      const open = recorded();
      const opening = recorded();

      open.add(...added);
      open.focus.shown({ group: "modified" }, "uncommitted");
      open.focus.toGroup("modified");
      opening.focus.toGroup("modified");
      opening.add(...added);

      const before = [...opening.done];

      opening.focus.shown({ group: "modified" }, "uncommitted");

      expect(open.done).toStrictEqual(entered(added));
      expect([before, opening.done]).toStrictEqual([[], entered(added)]);
    }),
  );
});

test("→ on the heading of a group whose view shows no bars moves focus nowhere", () => {
  const { done, focus } = recorded();

  focus.shown({ group: "staged" }, "uncommitted");
  focus.toGroup("staged");
  focus.toGroup("untracked");
  focus.shown({ group: "untracked" }, "uncommitted");

  expect(done).toStrictEqual([]);
});

test("a group keys open takes focus once the view of all of it shows, not of a file or files selected in it, nor of another group, and only once", () => {
  const { done, focus, add } = recorded();

  focus.toGroup("modified");
  add([1, 0], [0, 1], [0, 0]);
  focus.shown({ group: "modified", path: "0" }, "uncommitted");
  focus.shown({ group: "modified", paths: ["0", "1"] }, "uncommitted");
  focus.shown({ group: "staged" }, "uncommitted");

  expect(done).toStrictEqual([]);

  focus.shown({ group: "modified" }, "uncommitted");
  focus.shown({ group: "modified" }, "uncommitted");

  expect(done).toStrictEqual(shown([0, 0]));
});

// A group's view that shows its files after so many marked as reviewed, whose bars alone show.
function afterReviewed(reviewed: number) {
  const view = recorded();

  for (const file of Array.from({ length: reviewed }).keys()) {
    view.focus.addStop({ ...view.stop([file, fileBar]), unfold: () => {} });
  }

  view.focus.shown({ group: "modified" }, "uncommitted");

  return view;
}

test("keys that open a group move focus past the files marked as reviewed to the first hunk that shows, or its file's bar", () => {
  fc.assert(
    fc.property(fc.nat({ max: 3 }), places, (reviewed, added) => {
      const { done, focus, add } = afterReviewed(reviewed);
      const after = added.map(([file, bar]) => [file + reviewed, bar] as const);

      add(...after);
      focus.toGroup("modified");

      expect(done).toStrictEqual(entered(after));
    }),
  );
});

test("keys that open a group whose files are all marked as reviewed move focus to the first's bar", () => {
  const { done, focus } = afterReviewed(2);

  focus.toGroup("modified");

  expect(done).toStrictEqual(shown([0, fileBar]));
});

test("a group keys open doesn't take focus at once while the view shows a file or files selected in it, or another group", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);

  for (const view of [
    { group: "modified", path: "0" },
    { group: "modified", paths: ["0"] },
    { group: "staged" },
  ] as const) {
    focus.shown(view, "uncommitted");
    focus.toGroup("modified");
  }

  expect(done).toStrictEqual([]);
});

// Views of what's open in the uncommitted changes: a file's, files selected or a group's.
const uncommittedViews = fc.constantFrom(
  { group: "modified", path: "0" } as const,
  { group: "staged", paths: ["0", "1"] } as const,
  { group: "untracked" } as const,
);

test("→ in the uncommitted changes' row moves focus into the view of what's open in them once it shows, though a view of the committed files shows before it, and only once", () => {
  fc.assert(
    fc.property(places, uncommittedViews, (added, view) => {
      const { done, focus, add } = recorded();

      focus.shown({ group: "committed" }, "commits");
      focus.toGroup(undefined, "uncommitted");
      add(...added);
      focus.shown({ group: "committed" }, "commits");

      expect(done).toStrictEqual([]);

      focus.shown(view, "uncommitted");
      focus.shown(view, "uncommitted");

      expect(done).toStrictEqual(entered(added));
    }),
  );
});

test("→ in the uncommitted changes' row moves focus at once into the view of what's open in them, while it shows", () => {
  fc.assert(
    fc.property(places, uncommittedViews, (added, view) => {
      const { done, focus, add } = recorded();

      add(...added);
      focus.shown(view, "uncommitted");
      focus.toGroup(undefined, "uncommitted");

      expect(done).toStrictEqual(entered(added));
    }),
  );
});

// Moves of focus elsewhere: to a row, a heading, the filter, a file, a bar, a file's bar or a hunk's
// lines, or into another group's view, or into a view of the committed files, or into the sidebar,
// or a press of the pointer.
const moves: ((focus: KeyboardFocus) => void)[] = [
  (focus) => {
    focus.toRow({ group: "modified", path: "1" });
  },
  (focus) => {
    focus.toHeading("staged");
  },
  (focus) => {
    focus.toStop({ group: "untracked" });
  },
  (focus) => {
    focus.toFilter();
  },
  (focus) => {
    focus.toFile({ group: "modified", path: "1" }, () => {});
  },
  (focus) => {
    focus.toBarBy([0, 0], 1);
  },
  (focus) => {
    focus.toFileBy([1, fileBar], -1);
  },
  (focus) => {
    focus.toLinesBy([0, 0], 1);
  },
  (focus) => {
    focus.toGroup("staged");
  },
  (focus) => {
    focus.toGroup(undefined, "commits");
  },
  (focus) => {
    focus.toOverview();
  },
  (focus) => {
    focus.toBarAt([0, 0]);
  },
  (focus) => {
    focus.toSidebar("open");
  },
  (focus) => {
    focus.abandon();
  },
];

// What's done once focus moves elsewhere, and the view of the group "modified" shows, in a view
// with bars at the places, after keys open the group or not.
function movedElsewhere(
  added: readonly BarAt[],
  move: (focus: KeyboardFocus) => void,
  opened: boolean,
): string[] {
  const { done, focus, add, named } = recorded();

  add(...added);
  focus.addRow({ group: "modified", path: "1" }, named("row"));
  focus.addHeading("staged", named("staged"));
  focus.addHeading("untracked", named("untracked"));
  focus.addFilter(named("filter"));

  if (opened) {
    focus.toGroup("modified");
  }

  move(focus);
  focus.shown({ group: "modified" }, "uncommitted");

  return done;
}

test("a group keys open no longer takes focus once keys move focus elsewhere before its view shows", () => {
  fc.assert(
    fc.property(places, fc.constantFrom(...moves), (added, move) => {
      expect(movedElsewhere(added, move, true)).toStrictEqual(movedElsewhere(added, move, false));
    }),
  );
});

// Commits selected in COMMITS, by their hashes.
function commitIn(hash: string) {
  return { group: "commits", hash } as const;
}

test("keys moving focus into a group's view of what they're to show wait for the view that shows it, rather than one of the group that shows something else, as of the commit selected before", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);
  focus.toGroup("committed", commitIn("b"));
  focus.shown({ group: "committed" }, commitIn("a"));
  focus.shown({ group: "committed" });
  focus.shown({ group: "committed" }, "commits");

  expect(done).toStrictEqual([]);

  focus.shown({ group: "committed" }, commitIn("b"));

  expect(done).toStrictEqual(shown([0, 0]));
});

test("→ in a commit's row moves focus into the view of its files only once it shows them, not at once while it still shows the files of the commit selected before", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);
  focus.shown({ group: "committed" }, commitIn("a"));
  focus.toGroup("committed", commitIn("b"));

  expect(done).toStrictEqual([]);

  focus.shown({ group: "committed" }, commitIn("b"));

  expect(done).toStrictEqual(shown([0, 0]));
});

test("→ in a commit's row moves focus at once into the view of its files while it shows them, whatever else is selected in COMMITS, though not in NEW ON BASE", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);
  focus.shown({ group: "committed" }, commitIn("b"));
  focus.toGroup("committed", { group: "newOnBase", hash: "b" });
  focus.toGroup("committed", commitIn("b"));

  expect(done).toStrictEqual(shown([0, 0]));
});

test("keys moving focus into a view wait for it once it no longer shows, as once it's gone, until it shows again", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);
  focus.shown({ group: "staged" }, "uncommitted")();
  focus.toGroup("staged");

  expect(done).toStrictEqual([]);

  focus.shown({ group: "staged" }, "uncommitted");

  expect(done).toStrictEqual(shown([0, 0]));
});

test("a view that no longer shows leaves what shows after it, as one that takes its place", () => {
  const { done, focus, add } = recorded();

  add([0, 0]);

  const gone = focus.shown({ group: "modified" }, "uncommitted");

  focus.shown({ group: "staged" }, "uncommitted");
  gone();
  focus.toGroup("staged");

  expect(done).toStrictEqual(shown([0, 0]));
});
