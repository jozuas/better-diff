import type { Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { heading, hunkBar } from "./keyboard";
import { button, line, openFile } from "./panel";
import {
  changeA,
  changeAAndB,
  comment,
  deleteComment,
  editor,
  openReview,
  pending,
  review,
  saveWithEnter,
  sendTo,
  startComment,
  unfinished,
} from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  replyEditor,
  threadBy,
  threadOf,
  unfinishedReply,
} from "./threads";

const discard = "Discard draft?";

// Selects the first line changed in the file, with keys, from its hunk's bar.
async function selectFirst(page: Page, path: string): Promise<void> {
  await hunkBar(page, path).focus();
  await page.keyboard.press("ArrowRight");
}

test("starting a reply sets the comment being written aside, unfinished, under its line, and opens the reply's box at once, and starting another comment sets the reply aside", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(1) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Half a thought");

  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();

  await expect(replyEditor(page)).toBeFocused();
  await expect(editor(page)).toHaveCount(0);
  await expect(button(page, discard)).toHaveCount(0);
  await expect(unfinished(page, "Half a thought")).toContainText("Unfinished");
  await expect(button(page, "Review (1)")).toBeVisible();

  await page.keyboard.type("So it's");
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await selectFirst(page, "b.txt");
  await page.keyboard.press("m");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("");
  await expect(line(page, "TWO")).toBeVisible();
  await expect(button(page, "Review (2)")).toBeVisible();

  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  await expect(unfinishedReply(threadOf(page, "grace"), "So it's")).toContainText("Unfinished");
});

test("a comment set aside is finished by saving it in its box, and an edit set aside keeps what was written so far, unfinished, in the comment's place", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Half a thought");
  await startComment(page, "delta");
  await page.keyboard.type("Not needed");
  await buttonIn(unfinished(page, "Half a thought"), "Edit review comment").click();

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("Half a thought");
  await expect(button(page, "Save review comment")).toHaveText("Add comment");
  await expect(unfinished(page, "Not needed")).toBeVisible();

  await page.keyboard.press("End");
  await page.keyboard.type(", whole");
  await saveWithEnter(page);

  await expect(pending(page, "Half a thought, whole")).toBeVisible();

  await buttonIn(pending(page, "Half a thought, whole"), "Edit review comment").click();
  await editor(page).fill("Half a thought, or");
  await startComment(page, "charlie");

  await expect(editor(page)).toHaveValue("");
  await expect(unfinished(page, "Half a thought, or")).toBeVisible();
  await expect(pending(page, "")).toHaveCount(0);
  await expect(button(page, "Review (2)")).toBeVisible();
});

test("starting another comment where nothing's written yet leaves that, and one on the same line again keeps what's written", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "delta");
  await expect(editor(page)).toBeFocused();
  await startComment(page, "BRAVO");
  await expect(editor(page)).toHaveCount(1);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("Half a thought");
  await selectFirst(page, "a.txt");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("m");

  await expect(editor(page)).toHaveValue("Half a thought");
  await expect(editor(page)).toBeFocused();
  await expect(page.getByText(/^Lines /u)).toBeVisible();
  await expect(button(page, discard)).toHaveCount(0);
});

test("an edit goes on in the review with what's written of it under its line, and another started in the review sets it aside there", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");
  await buttonIn(pending(page, "Why uppercase?"), "Edit review comment").click();
  await editor(page).fill("Keep it");

  const opened = await openReview(page, 2);

  await buttonIn(pending(opened, "Why uppercase?"), "Edit review comment").click();

  await expect(editor(opened)).toHaveValue("Keep it");
  await expect(editor(opened)).toBeFocused();

  await page.keyboard.type(" lowercase");
  await buttonIn(pending(opened, "Not needed"), "Edit review comment").click();

  await expect(editor(opened)).toHaveValue("Not needed");
  await expect(editor(opened)).toBeFocused();
  await expect(unfinished(opened, "Keep it lowercase")).toBeVisible();
  await expect(pending(opened, "Why uppercase?")).toHaveCount(0);
  await expect(button(page, discard)).toHaveCount(0);
});

test("an edit of a comment that's sent meanwhile, or deleted on another client, goes on as a new comment on its line", async ({
  app,
  page,
  otherDevice,
  agents,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await otherDevice.app.openPanel();
  await agents.start("Reviewer");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await buttonIn(pending(page, "Why uppercase?"), "Edit review comment").click();
  await editor(page).fill("Keep it lowercase.");
  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect(review(page)).toHaveCount(0);
  await expect(editor(page)).toHaveValue("Keep it lowercase.");

  await button(page, "Save review comment").click();
  await expect(pending(page, "Keep it lowercase.")).toBeVisible();
  await buttonIn(pending(page, "Keep it lowercase."), "Edit review comment").click();
  await editor(page).fill("Keep it as it was.");
  await openFile(otherDevice.page, "MODIFIED FILES (1)", "a.txt");
  await deleteComment(pending(otherDevice.page, "Keep it lowercase."));

  await expect(editor(page)).toHaveAccessibleName("Review comment");
  await expect(button(page, "Save review comment")).toHaveText("Comment");
  await expect(editor(page)).toHaveValue("Keep it as it was.");
});

test("what's written of a comment stays once Paseo reloads, and once the tab closes", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Half a thought");
  await page.reload();

  await expect(editor(page)).toHaveValue("Half a thought");

  await editor(page).fill("Half a thought more");
  // The tab shows what closes it while the pointer is over it.
  await button(page, "Better Diff").hover();
  await button(page, "Close").click();
  await expect(editor(page)).toHaveCount(0);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(editor(page)).toHaveValue("Half a thought more");

  await editor(page).fill("");
  await page.reload();

  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
});

test("a box whose line shows again leaves focus where it is, and one that's typed in as the file changes keeps it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await startComment(page, "BRAVO");
  await page.keyboard.type("Half");
  writeFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO\ncharlie\ndelta\n");
  await expect(line(page, "first")).toBeVisible();
  await page.keyboard.type(" a thought");

  await expect(editor(page)).toHaveValue("Half a thought");

  await heading(page, "MODIFIED FILES (2)").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(line(page, "TWO")).toBeVisible();
  await page.keyboard.press("ArrowUp");

  await expect(editor(page)).toBeVisible();
  await expect(button(page, "a.txt")).toBeFocused();
});

test("a reply being written stays as its thread is resolved on GitHub", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await page.clock.install();
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's heard");

  github.threads = [threadBy("grace", { isResolved: true, resolvedBy: "grace" })];
  await page.clock.fastForward(60_000);

  await expect(buttonIn(threadOf(page, "grace"), "Unresolve thread")).toBeVisible();
  await expect(replyEditor(page)).toHaveValue("So it's heard");
});
