import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { hint, hunkBar, selectionOf, strip } from "./keyboard";
import { button, openFile } from "./panel";
import {
  answerWith,
  changeA,
  comment,
  editor,
  pending,
  saveWithEnter,
  startComment,
} from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  pendingReply,
  replyEditor,
  threadBy,
  threadOf,
} from "./threads";

const discard = "Discard draft?";

// Starts a comment on the first line changed, with its key.
async function startWithKey(page: Page): Promise<void> {
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("m");
  await expect(editor(page)).toBeFocused();
}

test("Escape asks before it discards what's written of a comment, which writing more takes back, and Escape again discards it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startWithKey(page);
  await page.keyboard.type("Why");
  await page.keyboard.press("Escape");

  await expect(button(page, discard)).toBeVisible();
  await expect(editor(page)).toBeFocused();
  await expect(hint(page, "Esc", "Discard draft")).toBeVisible();

  await page.keyboard.type(" uppercase?");

  await expect(button(page, discard)).toHaveCount(0);
  await expect(button(page, "Cancel review comment")).toBeVisible();
  await expect(editor(page)).toHaveValue("Why uppercase?");

  await page.keyboard.press("Escape");
  await answerWith(page, "Escape");

  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Pending review comment" })).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo"]);
});

test("Cancel asks before it discards what's changed of a comment, however long that takes to answer, but leaves one that says what it said, or nothing, at once", async ({
  app,
  page,
  repository,
}) => {
  await page.clock.install();
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await button(page, "Edit review comment").click();
  await editor(page).fill("Never mind");
  await button(page, "Cancel review comment").click();
  await page.clock.runFor(60_000);
  await button(page, discard).click();

  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("Enter");
  await editor(page).fill("Never mind");
  await editor(page).fill("Why uppercase? ");
  await page.keyboard.press("Escape");

  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await startComment(page, "delta");
  await editor(page).fill(" \n");
  await button(page, "Cancel review comment").click();

  await expect(editor(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual([]);
});

test("a comment or a reply is edited from the end of what it says", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why?\nIt's loud");
  await page.keyboard.press("Enter");
  await page.keyboard.type(", I think");
  await page.keyboard.press("Enter");

  await expect(pending(page, "Why?\nIt's loud, I think")).toBeVisible();

  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await page.keyboard.type("So it's heard");
  await saveWithEnter(page);
  await buttonIn(pendingReply(page, "So it's heard"), "Edit reply").click();
  await page.keyboard.type(", and seen");
  await page.keyboard.press("Enter");

  await expect(pendingReply(page, "So it's heard, and seen")).toBeFocused();
});

test("what's typed on right after Enter saved a comment does nothing, until there's a pause, or an arrow, but a key pressed alone does what it does", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startWithKey(page);
  await page.keyboard.type("Why uppercase?");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Very bad, see?\nNo");

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo"]);
  await expect(page.getByRole("checkbox", { name: "Reviewed", exact: true })).not.toBeChecked();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.waitForTimeout(600);
  await page.keyboard.press("m");
  await page.keyboard.type("And why here?");
  await page.keyboard.press("Enter");
  await page.keyboard.type("n");
  await page.keyboard.press("ArrowDown");

  await expect.poll(selectionOf(page)).toStrictEqual(["BRAVO"]);

  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.type(" At all?");
  await page.keyboard.press("Enter");
  await page.keyboard.press("n");

  await expect(pending(page, "And why here?")).toBeFocused();
});

test("the strip of keys has those of the box a comment, an edit or a reply is written in", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startWithKey(page);

  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Add comment(?:⇧↩|Shift\+Enter) New lineEsc Cancel$/u,
  );

  await page.keyboard.type("Why uppercase?");
  await saveWithEnter(page);
  await page.keyboard.press("n");
  await page.keyboard.press("Enter");

  await expect(hint(page, "↩|Enter", "Save")).toBeVisible();

  await page.keyboard.press("Escape");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await expect(replyEditor(page)).toBeFocused();

  await expect(hint(page, "↩|Enter", "Add reply")).toBeVisible();
  await expect(hint(page, "Esc", "Cancel")).toBeVisible();
  await expect(hint(page, "D", "Resolve")).toHaveCount(0);
});
