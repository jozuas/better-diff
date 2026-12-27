import { expect, test } from "vitest";

import { recorded, shown } from "../test/keyboard-focus";
import { fileBar, modeBar } from "./focus";
import type { SidebarTab } from "./tab-state";

// Has the sidebar show the tab, Files unless it's given, hidden or not, with what's done to it recorded.
function addSidebar(
  focus: ReturnType<typeof recorded>["focus"],
  done: string[],
  tab: SidebarTab = "files",
  hidden = true,
): void {
  focus.addSidebar({
    tab,
    hidden,
    toOpen: () => {
      done.push(`open in ${tab}`);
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

test("while the sidebar is hidden, an arrow pressed where keys act on nothing moves focus to the first hunk of the view's first file, or its bar if it has none, and shows it", () => {
  const withHunks = recorded();
  const withoutHunks = recorded();

  addSidebar(withHunks.focus, withHunks.done);
  withHunks.add([1, 0], [0, 1], [0, fileBar], [0, 0]);
  withHunks.focus.shown({ group: "modified" });
  withHunks.focus.toSidebar("open");
  addSidebar(withoutHunks.focus, withoutHunks.done);
  withoutHunks.add([1, 0], [0, modeBar], [0, fileBar]);
  withoutHunks.focus.shown({ group: "modified" });
  withoutHunks.focus.toSidebar("open");

  expect(withHunks.done).toStrictEqual(shown([0, 0]));
  expect(withoutHunks.done).toStrictEqual(shown([0, fileBar]));
});

test("while the sidebar is hidden, an arrow pressed where keys act on nothing moves focus nowhere in a view without bars", () => {
  const { done, focus } = recorded();

  addSidebar(focus, done);
  focus.shown({ group: "modified" });
  focus.toSidebar("open");

  expect(done).toStrictEqual([]);
});

test("while the sidebar is hidden, an arrow pressed where keys act on nothing waits for the view to show its hunks, rather than moving focus to its file's bar", () => {
  const { done, focus, add } = recorded();

  addSidebar(focus, done);
  add([0, fileBar]);
  focus.toSidebar("open");
  add([0, 0]);

  expect(done).toStrictEqual([]);

  focus.shown({ group: "modified", path: "0" });

  expect(done).toStrictEqual(shown([0, 0]));
});

test("where the sidebar shows the tab that has what's being written, focus moves to that, at once while it shows there, or else once it does", () => {
  const { done, focus, named } = recorded();

  addSidebar(focus, done, "pull", false);
  focus.toSidebar("draft", "pull");
  focus.addComment(1, named("comment"));

  expect(done).toStrictEqual([]);

  focus.addComment("draft", named("draft"));
  focus.toSidebar("draft", "pull");

  expect(done).toStrictEqual(["draft", "draft"]);
});
