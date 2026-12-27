import { expect, test } from "./fixtures";
import { hint, hunkBar, selectionOf, staged } from "./keyboard";
import { button, openFile, selectionBar } from "./panel";
import {
  changeA,
  confirmDelete,
  deleteButton,
  editor,
  openReview,
  pending,
  restoreButton,
  review,
  sendTo,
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

test("focus goes to a comment started with its button once it's saved, and to its hunk once it's left, or deleted with its button", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await page.keyboard.type("Why uppercase?");
  await button(page, "Save review comment").click();

  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await expect(hint(page, "↩|Enter", "Edit")).toBeVisible();

  await startComment(page, "delta");
  await page.keyboard.press("Escape");

  await expect(editor(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual([]);

  await deleteButton(pending(page, "Why uppercase?")).click();
  await confirmDelete(pending(page, "Why uppercase?")).click();

  await expect(pending(page, "Why uppercase?")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual([]);
});

test("focus goes to the thread once a reply started with its button is saved, or left, and the strip of keys has those of where focus is, whatever is read of the thread meanwhile", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const shown = threadOf(page, "grace");

  await buttonIn(shown, "Reply to thread").click();
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.type("So it's heard");
  await page.keyboard.press("Enter");

  await expect(shown).toBeFocused();
  await expect(hint(page, "D", "Resolve")).toBeVisible();

  await buttonIn(shown, "Reply to thread").click();
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(shown).toBeFocused();

  await buttonIn(shown, "Reply to thread").click();
  await expect(replyEditor(page)).toBeFocused();

  const reads = github.reads();

  github.threads = [threadBy("grace", { body: "Why me?" })];
  await page.clock.fastForward(60_000);
  await expect.poll(github.reads).toBeGreaterThan(reads);
  await expect(shown).toContainText("Why me?");

  await expect(hint(page, "↩|Enter", "Add reply")).toBeVisible();
  await expect(hint(page, "D", "Resolve")).toHaveCount(0);

  await button(page, "a.txt").focus();
  github.threads = [threadBy("grace", { body: "Why not?" })];
  await page.clock.fastForward(60_000);
  await expect(shown).toContainText("Why not?");

  await expect(hint(page, "↩|Enter", "Stage")).toBeVisible();
  await expect(hint(page, "D", "Resolve")).toHaveCount(0);
});

test("closing the review gives focus back with the lines selected before it was opened, and the bar over them, with its key or its button", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "delta");
  await editor(page).fill("Why a fourth?");
  await button(page, "Save review comment").click();
  await expect(pending(page, "Why a fourth?")).toBeFocused();
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("a");
  await expect(review(page)).toBeVisible();
  await expect(selectionBar(page)).toBeHidden();
  await page.keyboard.press("Escape");

  await expect(review(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo", "BRAVO"]);
  await expect(selectionBar(page)).toBeVisible();

  await openReview(page, 1);
  await page.keyboard.press("Escape");

  await expect(review(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo", "BRAVO"]);
  await expect(selectionBar(page)).toBeVisible();

  await page.keyboard.press("Enter");

  await expect.poll(() => staged(repository)).toContain("+BRAVO\n");
  expect(staged(repository)).not.toContain("+delta");
});

test("once the review's sent with focus on a comment, focus moves to the lines the comment was on, selected", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();
  await agents.start("Reviewer");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await editor(page).fill("Why uppercase?");
  await button(page, "Save review comment").click();
  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect(restoreButton(page)).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["BRAVO"]);
});

test("once a reply is deleted with its button, focus moves to its thread, and once a thread with focus is gone, to the lines it was on", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await page.keyboard.type("So it's heard");
  await buttonIn(threadOf(page, "grace"), "Save reply").click();
  await expect(threadOf(page, "grace")).toBeFocused();

  const kept = pendingReply(page, "So it's heard");

  await buttonIn(kept, "Delete reply").click();
  await confirmDelete(kept).click();

  await expect(threadOf(page, "grace")).toBeFocused();

  github.threads = [];
  await page.clock.fastForward(60_000);

  await expect(threadOf(page, "grace")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["alpha"]);
});
