import type { Page } from "@playwright/test";

import { commitAll, writeFile } from "../test/repository";
import { branchOff, commitFile, hint, saying, sidebarTab, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, hunkBar, status } from "./keyboard";
import { box, button, group, line } from "./panel";

// Expects the key to show under the button with the name, from its right edge.
async function expectKeyUnder(page: Page, name: string, key: RegExp): Promise<void> {
  await expect
    .poll(async () => {
      const under = await box(button(page, name));
      const shown = await box(page.getByRole("tooltip").filter({ hasText: key }));

      return (
        shown.y >= under.y + under.height &&
        Math.abs(shown.x + shown.width - (under.x + under.width)) < 1
      );
    })
    .toBe(true);
}

test("opening the panel, unless focus is in a text field, moves focus to the open file's row", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();

  await expect(button(page, "a.txt")).toBeFocused();
});

test("opening the panel with nothing open moves focus nowhere in it, rather than to the filter, where keys pressed next would be typed", async ({
  app,
  page,
}) => {
  await app.openPanel();
  await expect(line(page, "No changes")).toBeVisible();
  await page.evaluate(
    "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
  );

  await expect(page.getByRole("textbox", { name: "Filter files" })).not.toBeFocused();
});

test("opening the panel with nothing open in Files, as where nothing's uncommitted and the branch has no commits of its own, moves focus to the Files tab, so that C shows Commits", async ({
  app,
  page,
  repository,
}) => {
  commitFile(repository, "a.txt", "a\n", "Start");

  await app.openPanel();

  await expect(saying(page, "No changes")).toBeVisible();
  await expect(sidebarTab(page, "Files")).toBeFocused();
  await expect(hint(page, "C", "Commits")).toBeVisible();

  await page.keyboard.press("c");

  await expect(uncommittedRow(page, true)).toBeFocused();
  await expect(group(page, "RECENT COMMITS")).toHaveText([/^Start/u]);
  await expect(page.getByRole("textbox", { name: "Filter files" })).toHaveCount(0);
  expect(status(repository)).toBe("");
});

test("opening the panel while focus is in a text field, as Paseo's command center's, leaves focus there", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  const list = await app.holdList();

  await app.openPanel();
  await page.keyboard.press("ControlOrMeta+K");
  await expect(page.locator("input:focus")).toHaveCount(1);
  list();

  await expect(button(page, "a.txt")).toBeVisible();
  await expect(page.locator("input:focus")).toHaveCount(1);
  await expect(button(page, "a.txt")).not.toBeFocused();
});

// Asks Paseo's command center for Better Diff: its own item, rather than a workspace whose name
// has the words too, as the tests' have.
async function askCommandCenter(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+K");
  await page.keyboard.type("Better Diff");
  await page.getByRole("dialog").getByRole("button", { name: "Better Diff", exact: true }).click();
}

test("Better Diff in Paseo's command center opens the panel with focus in the open file's row", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.showWorkspace();
  await askCommandCenter(page);

  await expect(button(page, "a.txt")).toBeFocused();

  await page.getByRole("textbox", { name: "Filter files" }).click();
  await askCommandCenter(page);

  await expect(button(page, "a.txt")).toBeFocused();
});

// Whether focus is in the panel, which has the filter and the hunk's bar, and how many elements in
// it Tab reaches. A string, since the tests typecheck without the DOM library.
const tabbing = `(() => {
  const filter = document.querySelector('[aria-label="Filter files"]');
  const bar = document.querySelector('[role="group"][aria-label="Hunk 1 of a.txt"]');
  let panel = filter;

  while (panel !== null && !panel.contains(bar)) {
    panel = panel.parentElement;
  }

  return {
    focused: panel.contains(document.activeElement),
    reached: [...panel.querySelectorAll("*")].filter((element) => element.tabIndex >= 0).length,
  };
})()`;

test("Tab reaches nothing in the panel: every action has a key of its own, and Tab moves focus on out of the panel", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "b\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(line(page, "b")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  expect(await page.evaluate(tabbing)).toStrictEqual({ focused: true, reached: 0 });

  await page.keyboard.press("Tab");

  expect(await page.evaluate(tabbing)).toStrictEqual({ focused: false, reached: 0 });
});

test("Better Diff's settings page lists all the keys, by where focus is", async ({ app, page }) => {
  await app.openSettings();

  await expect(page.getByText("Keys in the file list", { exact: true })).toBeVisible();
  await expect(page.getByText("Show Files, and move to the filter", { exact: true })).toBeVisible();
  await expect(page.getByText("Stage the lines", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Menu {2}(?:⇧F10|Shift\+F10)$/u)).toBeVisible();
});

// Each bar has focus before the pointer comes to one of its buttons, so a key that focus showed
// would show by the time the pointer's does.
test("only the pointer shows a button's key, not focus resting on a bar", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "1\n2\n3\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "1\nx\n3\n");

  const tips = page.getByRole("tooltip");

  await app.openPanel();
  await hunkBar(page, "a.txt").focus();
  await button(page, "Discard Hunk").hover();
  await expectKeyUnder(page, "Discard Hunk", /^(?:⌫|Backspace)$/u);

  await expect(tips).toHaveCount(1);

  await page.keyboard.press("ArrowRight");
  await button(page, "Stage Lines").hover();

  await expect(tips).toHaveText(/^Stage Lines\s+(?:↩|Enter)$/u);
  await expect(tips).toHaveCount(1);

  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowUp");
  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();
  await button(page, "Stage").hover();
  await expectKeyUnder(page, "Stage", /^(?:⇧↩|Shift\+Enter)$/u);

  await expect(tips).toHaveCount(1);
});

test("the key that shows a tab shows under it once the pointer rests on it, but not under the tab that shows, where it would cover what the tab lists, as the base's name", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");

  await app.openPanel();
  await sidebarTab(page, "Commits").hover();

  await expect(sidebarTab(page, "Commits").getByRole("tooltip")).toHaveText("C");

  await sidebarTab(page, "Commits").click();

  await expect(button(page, "Base: origin/main")).toBeVisible();

  await page.waitForTimeout(1500);

  await expect(page.getByRole("tooltip")).toHaveCount(0);

  await sidebarTab(page, "Files").hover();

  await expect(sidebarTab(page, "Files").getByRole("tooltip")).toHaveText("F");
  expect(status(repository)).toBe("?? b.txt\n");
});
