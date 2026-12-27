import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { fileBar, headingOf, hint, hunkBar } from "./keyboard";
import { line, openFile } from "./panel";
import { changeAAndB, comment, pending } from "./review";
import { reviewedBox } from "./reviewed";
import { answerGitHub, onLine, threadBy, threadOf } from "./threads";

async function expectFileKeys(page: Page, marks: "Reviewed" | "Unmark"): Promise<void> {
  await expect(hint(page, "V", marks)).toBeVisible();
  await expect(hint(page, "⌥↓ ⌥↑|Alt\\+↓ Alt\\+↑", "File")).toBeVisible();
}

test("with focus on a pending comment, V marks its file as reviewed, or unmarks it, and Alt+↓ and Alt+↑ move focus to the next file's bar, and to its own file's", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();
  await comment(page, "BRAVO", "Why uppercase?");
  await pending(page, "Why uppercase?").focus();
  await expectFileKeys(page, "Reviewed");
  await page.keyboard.press("Alt+ArrowDown");

  await expect(fileBar(page, "MODIFIED b.txt")).toBeFocused();

  await pending(page, "Why uppercase?").focus();
  await page.keyboard.press("Alt+ArrowUp");

  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();

  await pending(page, "Why uppercase?").focus();
  await page.keyboard.press("v");

  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await expect(line(page, "BRAVO")).toHaveCount(0);
  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();

  await page.keyboard.press("e");
  await pending(page, "Why uppercase?").focus();
  await expectFileKeys(page, "Unmark");
  await page.keyboard.press("v");

  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();
  await expect(pending(page, "Why uppercase?")).toBeFocused();
});

test("with focus on a thread, or on a hunk's lines, in one file's view, V marks the file as reviewed, with focus still there, and Alt+↓ opens the next file", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();
  await expectFileKeys(page, "Reviewed");
  await page.keyboard.press("v");

  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await expect(threadOf(page, "grace")).toBeFocused();
  await expectFileKeys(page, "Unmark");

  await page.keyboard.press("Alt+ArrowDown");

  await expect(fileBar(page, "MODIFIED b.txt")).toBeFocused();

  await page.keyboard.press("Alt+ArrowUp");
  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(hint(page, "M", "Comment")).toBeVisible();
  await page.keyboard.press("Alt+ArrowDown");

  await expect(fileBar(page, "MODIFIED b.txt")).toBeFocused();
});
