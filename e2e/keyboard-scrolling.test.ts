import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  changeTwoTallHunks,
  heading,
  hint,
  hunkBar,
  selectionOf,
  status,
  writeLong,
} from "./keyboard";
import { line, openFile } from "./panel";
import { editor, startComment } from "./review";

// Opens the view of three new files, each taller than the view, with focus on the first's hunk.
async function openLongFiles(page: Page, repository: string): Promise<void> {
  writeLong(repository, "a.txt", "a");
  writeLong(repository, "b.txt", "b");
  writeLong(repository, "c.txt", "c");
  await heading(page, "UNTRACKED FILES (3)").click();
  await hunkBar(page, "a.txt").focus();
}

test("once a key that scrolls the view has taken the bar with focus out of it, focus is on the first hunk's bar in view, which keys act on", async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();
  await openLongFiles(page, repository);
  await page.keyboard.press("End");

  await expect(line(page, "c 60")).toBeInViewport();
  await expect(hunkBar(page, "c.txt")).toBeFocused();
  await expect(hunkBar(page, "c.txt")).toBeInViewport();

  await page.keyboard.press("Home");

  await expect(line(page, "a 1")).toBeInViewport();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("Space");

  await expect(line(page, "a 1")).not.toBeInViewport();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await expect(async () => {
    await page.keyboard.press("PageDown");
    await expect(hunkBar(page, "b.txt")).toBeFocused({ timeout: 500 });
  }).toPass();
  await expect(line(page, "a 1")).not.toBeInViewport();

  await page.keyboard.press("Enter");

  await expect.poll(() => status(repository)).toBe("A  b.txt\n?? a.txt\n?? c.txt\n");
});

test("a key that scrolls the view leaves the lines selected, and focus in what's being written, though they go out of view", async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();
  await openLongFiles(page, repository);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("End");

  await expect(line(page, "c 60")).toBeInViewport();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["a 1"]);

  await page.keyboard.press("Home");
  await startComment(page, "a 2");
  await page.keyboard.type("Why?");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await page.keyboard.type(" And how?");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Why? And how?");
});

test("scrolling the view with the pointer leaves focus where it is", async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();
  await openLongFiles(page, repository);
  await line(page, "a 1").hover();
  await page.mouse.wheel(0, 3000);

  await expect(line(page, "a 60")).not.toBeInViewport();
  await expect(line(page, "a 1")).not.toBeInViewport();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
});

test("the strip of keys names the key that reads on in a hunk taller than the view, and not in one that shows whole", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();

  await expect(hint(page, "Space", "Page down")).toBeVisible();

  writeLong(repository, "b.txt", "b");
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await expect(line(page, "b 1")).toBeVisible();
  await hunkBar(page, "b.txt").focus();

  await expect(hint(page, "Space", "Page down")).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 2000 });
  await hunkBar(page, "b.txt").blur();
  await hunkBar(page, "b.txt").focus();

  await expect(hint(page, "↓ ↑", "Move")).toBeVisible();
  await expect(hint(page, "Space", "Page down")).toBeHidden();
});
