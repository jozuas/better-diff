import type { Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { heading, hint, hunkBar, selectionOf, strip } from "./keyboard";
import { box, button, openFile, selectLines } from "./panel";
import { changeA, changeAAndB, messageBox, review, saveWithEnter } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  onSide,
  openedBy,
  pendingReply,
  pullPage,
  replyEditor,
  threadBy,
  threadOf,
} from "./threads";

// Until the page has shown enough frames for the lines around what it scrolled to to be laid out.
async function severalFrames(page: Page): Promise<void> {
  await page.evaluate(`new Promise((resolve) => {
    let left = 30;
    function next() {
      left -= 1;
      if (left === 0) resolve();
      else requestAnimationFrame(next);
    }
    next();
  })`);
}

test("T and Shift+T, and on a thread the arrows, move focus through the unresolved threads that show under a line, in whichever file, and Escape back to the lines it's on", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
    { thread: threadBy("ada", { isResolved: true }), place: onSide("new", 3) },
    { thread: threadBy("ken"), place: onSide("new", 5) },
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("alan"), place: { kind: "nowhere", why: "gone", path: "a.txt" } },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await hunkBar(page, "a.txt").focus();

  await expect(hint(page, "T", "Threads")).toBeVisible();

  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("t");

  await expect(threadOf(page, "ken")).toBeFocused();

  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();

  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "ken")).toBeFocused();

  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(threadOf(page, "ken")).toBeFocused();

  await page.keyboard.press("ArrowUp");

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["alpha"]);
});

test("T and Shift+T go on from the file or the line focus is in, wherever they went last, and from there only while focus is in no file", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  writeFile(repository, "c.txt", "one\n");
  await answerGitHub(page, [
    { thread: threadBy("linus"), place: onSide("new", 1, "c.txt") },
    { thread: threadBy("ken"), place: onSide("new", 2, "b.txt") },
    { thread: threadBy("ada"), place: onSide("new", 5) },
    { thread: threadBy("grace"), place: onLine(2) },
  ]);
  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "c.txt");
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();

  await button(page, "b.txt").focus();
  await page.keyboard.press("t");

  await expect(threadOf(page, "ken")).toBeFocused();

  await button(page, "b.txt").focus();
  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "ada")).toBeFocused();

  await heading(page, "UNTRACKED FILES (1)").focus();
  await page.keyboard.press("t");

  await expect(threadOf(page, "ken")).toBeFocused();

  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await selectLines(page, "bravo");
  await page.keyboard.press("t");

  await expect(threadOf(page, "ada")).toBeFocused();
});

test("T shows a thread taller than the view from its top, under the bars", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    {
      thread: threadBy("grace", { body: Array.from({ length: 60 }, () => "Why?").join("\n\n") }),
      place: onSide("new", 5),
    },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(async () => {
    const bar = await box(hunkBar(page, "a.txt"));
    const { y } = await box(threadOf(page, "grace"));

    expect(y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(y).toBeLessThan(bar.y + bar.height + 10);
  }).toPass();
});

test("T shows a thread past a diff whose lines wrap, whose height is only guessed at until it's near the view", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  writeFile(repository, "a.txt", `${"long ".repeat(60)}\n`.repeat(100));
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 2, "b.txt") }]);
  await app.openPanel();
  await heading(page, "MODIFIED FILES (2)").click();
  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  await severalFrames(page);

  await expect(threadOf(page, "grace")).toBeInViewport({ ratio: 1 });
});

test("with focus on a thread, Enter replies, with focus back on it once saved, and Enter and Backspace edit and delete the reply N moves to", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");

  const shown = threadOf(page, "grace");

  await expect(shown).toBeFocused();
  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) ReplyD ResolveG Send to agentO GitHub↓ ↑ Move(?:⎋|Esc) Lines/u,
  );

  await page.keyboard.press("Enter");
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.type("So it's heard");
  await saveWithEnter(page);

  await expect(shown).toBeFocused();

  await page.keyboard.press("n");

  const pendingOne = pendingReply(page, "So it's heard");

  await expect(pendingOne).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(replyEditor(page)).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(pendingOne).toBeFocused();

  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");

  await expect(pendingReply(page, "")).toHaveCount(0);
  await expect(shown).toBeFocused();
});

test("with focus on a thread, D resolves it, arrow right unfolds it and arrow left folds it, and then goes back to its lines, and D unresolves it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");
  await page.keyboard.press("d");

  const shown = threadOf(page, "grace");
  const fold = buttonIn(shown, "Resolved by ada");

  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(shown).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(fold).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("ArrowLeft");

  await expect(fold).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("d");

  await expect(buttonIn(shown, "Resolve thread")).toBeVisible();

  await page.keyboard.press("ArrowLeft");

  await expect(hunkBar(page, "a.txt")).toBeFocused();
});

test("O opens the thread with focus on GitHub, under its line and in the review", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();

  async function pressO(): Promise<void> {
    await page.keyboard.press("o");
  }

  expect(await openedBy(page, pressO)).toBe(`${pullPage}#discussion_grace`);

  await page.keyboard.press("a");
  await expect(messageBox(review(page))).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(threadOf(review(page), "grace")).toBeFocused();

  expect(await openedBy(page, pressO)).toBe(`${pullPage}#discussion_grace`);
});

test("in the review, the arrows move through the threads and the replies to them, Enter replies, D resolves, with focus on what takes the thread's place, and arrow right shows the resolved ones, or one in its diff", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 3) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();
  await page.keyboard.press("ArrowDown");

  await expect(threadOf(opened, "grace")).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(replyEditor(opened)).toBeFocused();
  await page.keyboard.type("So it's heard");
  await page.keyboard.press("Enter");
  await expect(threadOf(opened, "grace")).toBeFocused();
  await page.keyboard.press("ArrowDown");

  await expect(pendingReply(opened, "So it's heard")).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("d");

  await expect(threadOf(opened, "linus")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");

  await expect(threadOf(opened, "grace")).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(opened).toHaveCount(0);
});
