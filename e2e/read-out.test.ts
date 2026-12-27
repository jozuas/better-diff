import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { hunkBar } from "./keyboard";
import { openFile } from "./panel";
import {
  changeA,
  editor,
  pending,
  review,
  saveWithEnter,
  startComment,
  unfinished,
} from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  pendingReply,
  pullTab,
  replyEditor,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

// What a screen reader's told to read out as it happens, which says just that.
function readOut(scope: Page | Locator, text: string): Locator {
  return scope.locator('[aria-live="polite"]').getByText(text, { exact: true });
}

test("a screen reader reads out the lines keys select, one with what it says and several by their numbers, and that none are, and a comment's box says which it's on", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");

  await expect(readOut(page, "Removed line 3: bravo")).toBeAttached();

  await page.keyboard.press("ArrowDown");

  await expect(readOut(page, "Added line 3: BRAVO")).toBeAttached();

  await page.keyboard.press("Shift+ArrowDown");

  await expect(readOut(page, "Lines 3 to 4 selected")).toBeAttached();

  await page.keyboard.press("m");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveAccessibleDescription("On lines 3\u20134 of a.txt");

  await page.keyboard.press("Escape");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(readOut(page, "No lines selected")).toBeAttached();
});

test("a screen reader reads out that a comment's saved, and what's asked before it's deleted, under its line and in the review, and says of it which line it's on", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("m");
  await page.keyboard.type("Why uppercase?");
  await saveWithEnter(page);

  await expect(readOut(page, "Review comment saved")).toBeAttached();

  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await expect(pending(page, "Why uppercase?")).toHaveAccessibleDescription("On line 3 of a.txt");

  await page.keyboard.press("Backspace");

  await expect(readOut(page, "Confirm delete?")).toBeAttached();

  await page.keyboard.press("Escape");
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(pending(opened, "Why uppercase?")).toHaveAccessibleDescription("On line 3 of a.txt");
  await expect(readOut(opened, "Confirm delete?")).toHaveCount(0);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Backspace");

  await expect(readOut(opened, "Confirm delete?")).toBeAttached();
});

test("a screen reader reads out that a reply's saved, and says of it whose thread it's to, and where, and that it resolves that, and of the thread, and its row, that a reply's pending", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();

  await expect(threadOf(page, "grace")).toHaveAccessibleDescription("");

  await page.keyboard.press("Enter");

  await expect(replyEditor(page)).toHaveAccessibleDescription("To grace, line 2 of a.txt");

  await page.keyboard.type("Renamed it");
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(readOut(page, "Reply saved, resolves once posted")).toBeAttached();
  await expect(pendingReply(page, "Renamed it")).toHaveAccessibleDescription(
    "To grace, line 2 of a.txt, resolves once posted",
  );
  await expect(threadOf(page, "grace")).toHaveAccessibleDescription("1 reply pending");

  await pullTab(page).click();

  await expect(threadRow(page, "grace")).toHaveAccessibleDescription("1 reply pending");
});

test("a screen reader reads out that a comment half written is kept, as a reply's started, and of the thread that its reply's pending, once that's kept so too", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await page.keyboard.type("Half a thought");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();

  await expect(readOut(page, "Review comment kept, unfinished")).toBeAttached();
  await expect(unfinished(page, "Half a thought")).toHaveAccessibleDescription(
    "On line 3 of a.txt",
  );

  await page.keyboard.type("So it's");
  await startComment(page, "delta");

  await expect(readOut(page, "Reply kept, unfinished")).toBeAttached();
  await expect(threadOf(page, "grace")).toHaveAccessibleDescription("1 reply pending");
});
