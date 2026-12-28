import type { Page } from "@playwright/test";

import { deleteFile, runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { heading, hint, hunkBar, selectionOf, strip } from "./keyboard";
import { button, line, openFile } from "./panel";
import {
  answerWith,
  changeA,
  changeAAndB,
  comment,
  confirmDelete,
  deleteButton,
  editor,
  pending,
  saveWithEnter,
} from "./review";

// Comments on two lines of `a.txt`, one that names each, and then on one of `b.txt`, whose diff
// stays open, once changeAAndB has changed them.
async function commentOnThree(page: Page): Promise<void> {
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await comment(page, "delta", "Last of a");
  await comment(page, "BRAVO", "First of a");
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "Only one of b");
}

test("N and Shift+N move focus through the pending comments, in the order the review lists them, opening the file of each no diff shows, and past the last to the first", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await commentOnThree(page);
  await button(page, "a.txt").focus();

  await expect(hint(page, "N", "Comments")).toBeVisible();

  await page.keyboard.press("n");

  await expect(pending(page, "First of a")).toBeFocused();
  await expect(line(page, "BRAVO")).toBeVisible();

  await page.keyboard.press("n");

  await expect(pending(page, "Last of a")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Only one of b")).toBeFocused();
  await expect(line(page, "TWO")).toBeVisible();

  await page.keyboard.press("n");

  await expect(pending(page, "First of a")).toBeFocused();

  await page.keyboard.press("Shift+N");

  await expect(pending(page, "Only one of b")).toBeFocused();

  await page.keyboard.press("ArrowUp");

  await expect(pending(page, "Last of a")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(pending(page, "Only one of b")).toBeFocused();
});

test("N passes over a comment no diff can show, as one on a file that's gone", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\ntwo\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "two", "Only one of b");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Last of a");
  await comment(page, "BRAVO", "First of a");
  deleteFile(repository, "b.txt");
  await expect(heading(page, "UNTRACKED FILES (1)")).toBeHidden();
  await button(page, "a.txt").focus();
  await page.keyboard.press("n");

  await expect(pending(page, "First of a")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Last of a")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "First of a")).toBeFocused();

  await page.keyboard.press("Shift+N");

  await expect(pending(page, "Last of a")).toBeFocused();
});

test("with focus on a comment, Enter edits it, and focus goes back to it once the edit's saved or left, and the arrow left and Escape move focus back to its lines, selected again", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("m");
  await page.keyboard.type("Why uppercase?");
  await saveWithEnter(page);

  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Edit(?:⌫|Backspace) DeleteG Send to agentA Review/u,
  );

  await page.keyboard.press("Enter");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Why uppercase?");

  await editor(page).fill("Why so loud?");
  await saveWithEnter(page);

  await expect(pending(page, "Why so loud?")).toBeFocused();

  await page.keyboard.press("Enter");
  await editor(page).fill("Never mind");
  await page.keyboard.press("Escape");
  await answerWith(page, "Escape");

  await expect(pending(page, "Why so loud?")).toBeFocused();

  await page.keyboard.press("ArrowLeft");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo", "BRAVO"]);

  await page.keyboard.press("n");

  await expect(pending(page, "Why so loud?")).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo", "BRAVO"]);
});

test("backspace on a comment deletes it once confirmed, which Escape takes back, and focus moves to its lines, from which N goes on to the comment after it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await commentOnThree(page);
  await button(page, "a.txt").focus();
  await page.keyboard.press("n");

  await expect(pending(page, "First of a")).toBeFocused();

  await page.keyboard.press("Backspace");

  await expect(confirmDelete(pending(page, "First of a"))).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(deleteButton(pending(page, "First of a"))).toBeVisible();
  await expect(pending(page, "First of a")).toBeFocused();

  await page.keyboard.press("Backspace");
  await answerWith(page, "Backspace");

  await expect(pending(page, "First of a")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["BRAVO"]);

  await page.keyboard.press("n");

  await expect(pending(page, "Last of a")).toBeFocused();

  await page.reload();

  await expect(button(page, "Review (2)")).toBeVisible();
  expect(runGit(repository, ["diff", "--name-only"])).toBe("a.txt\nb.txt\n");
});

test("a press on a comment moves focus to it, and its buttons teach their keys once the pointer rests on them", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await page.getByText("Why uppercase?", { exact: true }).click();

  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Edit")).toBeVisible();

  await button(page, "Edit review comment").hover();

  await expect(page.getByRole("tooltip")).toHaveText(/^Edit\s+(?:↩|Enter)$/u);

  await deleteButton(pending(page, "Why uppercase?")).hover();

  await expect(page.getByRole("tooltip")).toHaveText(/^Delete\s+(?:⌫|Backspace)$/u);
});
