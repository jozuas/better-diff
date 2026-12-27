import type { Page } from "@playwright/test";

import { commitAll, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { heading, hint, hunkBar, selectionOf, writeLong } from "./keyboard";
import { box, button, line, openFile } from "./panel";
import { changeA, comment, openReview, pending, sendTo } from "./review";

// Presses the pointer on the strip of keys along the bottom of the panel, which takes no focus of
// its own, so focus is then on the panel itself.
async function pressStrip(page: Page): Promise<void> {
  await page.getByRole("note", { name: "Keys", exact: true }).click();
}

test("an arrow with focus nowhere in the panel that keys act on, as after a press on empty space in it, moves focus to the open file's row", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();

  await pressStrip(page);
  await expect(button(page, "a.txt")).not.toBeFocused();
  await page.keyboard.press("ArrowUp");

  await expect(button(page, "a.txt")).toBeFocused();

  await pressStrip(page);
  await page.keyboard.press("ArrowRight");

  await expect(button(page, "a.txt")).toBeFocused();

  await pressStrip(page);
  await page.keyboard.press("ArrowLeft");

  await expect(button(page, "a.txt")).toBeFocused();

  const strip = await box(page.getByRole("note", { name: "Keys", exact: true }));

  await page.mouse.click(strip.x + strip.width - 40, strip.y - 40);
  await expect(button(page, "a.txt")).not.toBeFocused();
  await page.keyboard.press("ArrowDown");

  await expect(button(page, "a.txt")).toBeFocused();
});

test("an arrow with focus nowhere in the panel moves it to the open group's heading, to the open file's group's heading while the group is collapsed, and with nothing open, to the filter", async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();
  await expect(line(page, "No changes")).toBeVisible();
  await pressStrip(page);
  await page.keyboard.press("ArrowDown");

  await expect(page.getByRole("textbox", { name: "Filter files" })).toBeFocused();

  writeFile(repository, "a.txt", "a\n");
  await heading(page, "UNTRACKED FILES (1)").click();
  await pressStrip(page);
  await page.keyboard.press("ArrowDown");

  await expect(heading(page, "UNTRACKED FILES (1)")).toBeFocused();

  await button(page, "a.txt").click();
  await button(page, "UNTRACKED FILES").click();
  await expect(button(page, "a.txt")).toBeHidden();
  await pressStrip(page);
  await page.keyboard.press("ArrowDown");

  await expect(heading(page, "UNTRACKED FILES (1)")).toBeFocused();
});

test("← from a bar of a file whose group is collapsed moves focus to the group's heading", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "a\n");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(line(page, "a")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await button(page, "UNTRACKED FILES").click();
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowLeft");

  await expect(heading(page, "UNTRACKED FILES (1)")).toBeFocused();
});

test("Tab from the file list doesn't stop at a diff taller than the view, which a browser has Tab reach as it scrolls", async ({
  app,
  page,
  repository,
}) => {
  writeLong(repository, "a.txt", "a");
  commitAll(repository);
  writeLong(repository, "a.txt", "b");

  await app.openPanel();
  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");

  await expect(button(page, "a.txt")).not.toBeFocused();
  await expect(hunkBar(page, "a.txt")).not.toBeFocused();
  expect(
    await page.evaluate(
      `document.querySelector('[aria-label="Filter files"]').closest('[tabindex="-1"]:has([role="note"])').contains(document.activeElement)`,
    ),
  ).toBe(false);
});

test("focus on the bar's Review, or on what restores a review sent, is nowhere keys act on: the strip has the keys that work there, and an arrow moves focus into the panel", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();
  await agents.start("Reviewer");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await button(page, "Review (1)").focus();

  await expect(hint(page, "↓", "File list")).toBeVisible();
  await expect(hint(page, "A", "Review")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(button(page, "a.txt")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Stage")).toBeVisible();

  await sendTo(page, await openReview(page, 1), "Reviewer");
  await button(page, "Restore sent review").focus();

  await expect(hint(page, "↓", "File list")).toBeVisible();

  await button(page, "Restore sent review").click();
  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();
});

test("a click on a button of the bar under the diff leaves focus, and the lines selected, as they are in the panel", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();
  await agents.start("Reviewer");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(button(page, "Restore sent review")).toBeVisible();
  await expect.poll(selectionOf(page)).toStrictEqual(["BRAVO"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowRight");
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo"]);
  await button(page, "Restore sent review").click();

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo"]);
});
