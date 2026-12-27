import type { Locator, Page } from "@playwright/test";

import { worktreeFile, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeTwoTallHunks, hunkBar, writeLong } from "./keyboard";
import { changeLines, countOn, counts } from "./numbered";
import { box, button, line, openFile, scrollToTop, selectionBar, selectLines } from "./panel";
import { editor, pending, startComment } from "./review";
import { answerGitHub, buttonIn, onLine, onSide, replyEditor, threadBy, threadOf } from "./threads";

const minute = 60 * 1000;

// The author's thread, several lines tall, on one of the lines the second hunk of changeTwoTallHunks
// adds, "second <number>", or as many before the first of them.
function threadOn(author: string, number: number) {
  const body = [author, "asks", "several", "things"].join("\n\n");

  return { thread: threadBy(author, { body }), place: onSide("new", 100 + number) };
}

async function topOf(shown: Locator): Promise<number> {
  const { y } = await box(shown);

  return y;
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Scrollable {
  scrollIntoView: (options: { block: "end" }) => void;
}

// Scrolls the element's view to show the element at its bottom.
async function scrollToBottom(shown: Locator): Promise<void> {
  await shown.evaluate((element: Scrollable) => {
    element.scrollIntoView({ block: "end" });
  });
}

test("the box of a comment being typed stays where it is as threads show above it, and as an agent adds lines above it", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3), threadOn("bob", 6)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 1");
  await startComment(page, "second 9");
  await page.keyboard.type("Could this ");

  const y = await topOf(editor(page));

  answer();

  await expect(threadOf(page, "bob")).toBeVisible();
  expect(await topOf(editor(page))).toBe(y);

  await page.keyboard.type("be read once");
  writeFile(
    repository,
    "a.txt",
    `${"new\n".repeat(20)}${String(worktreeFile(repository, "a.txt"))}`,
  );

  await expect(line(page, "new")).toHaveCount(20);
  expect(await topOf(editor(page))).toBe(y);
  await expect(editor(page)).toHaveValue("Could this be read once");
});

test("the line at the view's top stays where it is as threads show above it once they're read", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 8");

  const y = await topOf(line(page, "second 8"));

  answer();

  await expect(threadOf(page, "grace")).toHaveCount(1);
  expect(await topOf(line(page, "second 8"))).toBe(y);
});

test("unchanged lines the viewer has shown stay shown, and those in view where they are, as a thread shows among them, and as it's resolved on GitHub", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [100]);
  await page.clock.install();

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(50) }]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await countOn(page, 1, 96).click();
  await scrollToTop(page, "a 60");

  const y = await topOf(line(page, "a 60"));

  answer();

  await expect(threadOf(page, "grace")).toHaveCount(1);
  expect(await topOf(line(page, "a 60"))).toBe(y);
  await expect(counts(page)).toHaveCount(1);

  github.threads = [threadBy("grace", { isResolved: true })];
  await page.clock.fastForward(minute);

  await expect(buttonIn(threadOf(page, "grace"), "Resolved")).toHaveCount(1);
  expect(await topOf(line(page, "a 60"))).toBe(y);
  await expect(counts(page)).toHaveCount(1);
});

test("what has focus in the diff stays where it is as threads show between it and the view's top", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", -53)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await line(page, "line 58").click();
  await scrollToTop(page, "first 34");

  const bar = hunkBar(page, "a.txt", 2);
  const y = await topOf(bar);

  await expect(bar).toBeFocused();

  answer();

  await expect(threadOf(page, "grace")).toBeInViewport();
  expect(await topOf(bar)).toBe(y);
});

// How far above the line the bar over the selected lines is, each time it's called.
function barOver(page: Page, text: string): () => Promise<number> {
  return async () => {
    const at = await topOf(line(page, text));

    return at - (await topOf(selectionBar(page)));
  };
}

test("the lines selected stay where they are as threads show above them, though the bar of their hunk, which has focus, is stuck at the view's top", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 8");
  await selectLines(page, "second 12");

  const y = await topOf(line(page, "second 12"));

  await expect(hunkBar(page, "a.txt", 2)).toBeFocused();

  answer();

  await expect(threadOf(page, "grace")).toHaveCount(1);
  expect(await topOf(line(page, "second 12"))).toBe(y);
});

test("the bar over the lines selected stays with them as threads show above them", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 1");
  await selectLines(page, "second 9");

  const over = barOver(page, "second 9");

  await expect.poll(over).toBeGreaterThan(20);

  const before = await over();

  answer();

  await expect(threadOf(page, "grace")).toHaveCount(1);
  await expect.poll(over).toBeCloseTo(before, 0);
});

test("in a group's view, the bar over the lines selected stays with them as an agent adds lines to the diff above", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\n");
  writeLong(repository, "b.txt", "b");

  await app.openPanel();
  await button(page, "UNTRACKED FILES (2)").click();
  await selectLines(page, "b 9");

  const over = barOver(page, "b 9");

  await expect.poll(over).toBeGreaterThan(20);

  const before = await over();

  writeFile(repository, "a.txt", `one\n${"new\n".repeat(5)}`);

  await expect(line(page, "new")).toHaveCount(5);
  await expect.poll(over).toBeCloseTo(before, 0);
});

// Expects the box to have focus and show, whole, with the button under it, at the bottom of the view,
// which is there, as it was scrolled no further than that took.
async function expectWhole(typed: Locator, saves: Locator, bottom: number): Promise<void> {
  await expect(typed).toBeFocused();
  await expect(typed).toBeInViewport({ ratio: 1 });
  await expect(saves).toBeInViewport({ ratio: 1 });

  const { y, height } = await box(saves);

  expect(y + height).toBeLessThanOrEqual(bottom);
  expect(y + height).toBeGreaterThan(bottom - 20);
}

test("the box of a comment, an edit or a reply opened at the view's bottom shows whole, with its buttons, and moves the view no further than that takes", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);
  await answerGitHub(page, [threadOn("grace", 30)]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toHaveCount(1);
  await scrollToBottom(line(page, "second 9"));

  const at = await box(line(page, "second 9"));
  const bottom = at.y + at.height;

  await startComment(page, "second 9");
  await expectWhole(editor(page), button(page, "Save review comment"), bottom);

  await page.keyboard.type("Could this be read once");
  await page.keyboard.press("Enter");

  const edit = buttonIn(pending(page, "Could this be read once"), "Edit review comment");

  await scrollToBottom(edit);
  await edit.click();
  await expectWhole(editor(page), button(page, "Save review comment"), bottom);

  await page.keyboard.press("Escape");

  const replies = buttonIn(threadOf(page, "grace"), "Reply to thread");

  await scrollToBottom(replies);
  await replies.click();
  await expectWhole(replyEditor(page), button(page, "Save reply"), bottom);
});
