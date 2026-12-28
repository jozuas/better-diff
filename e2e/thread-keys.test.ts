import type { Page } from "@playwright/test";

import type { ThreadPlace } from "../shared/pull-threads";
import { placeRemoved } from "../shared/removed";
import { threadComment } from "../test/pull-threads";
import { commitAll, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { heading, hint, hunkBar, selectionOf, strip } from "./keyboard";
import { box, button, line, openFile, selectLines } from "./panel";
import { answerWith, changeA, changeAAndB, comment, pending, saveWithEnter } from "./review";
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
  threadRow,
} from "./threads";

// On a line of `a.txt` that its uncommitted changes remove, and where that comes among the lines left.
function onRemoved(at: number, order: number): ThreadPlace {
  return { kind: "lines", on: [{ path: "a.txt", side: "old", line: at }], order };
}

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

test("among removed lines, T and N, and with Shift, go on from the one focus is on, to those under the ones after it, or before it", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "kept\none\ntwo\nthree\nlast\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "kept\nlast\n");
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onRemoved(2, placeRemoved(1, 1)) },
    { thread: threadBy("linus"), place: onRemoved(4, placeRemoved(1, 3)) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "one", "Why one?");
  await comment(page, "three", "Why three?");

  await selectLines(page, "two");
  await page.keyboard.press("t");
  await expect(threadOf(page, "linus")).toBeFocused();

  await selectLines(page, "two");
  await page.keyboard.press("Shift+T");
  await expect(threadOf(page, "grace")).toBeFocused();

  await selectLines(page, "two");
  await page.keyboard.press("n");
  await expect(pending(page, "Why three?")).toBeFocused();

  await selectLines(page, "two");
  await page.keyboard.press("Shift+N");
  await expect(pending(page, "Why one?")).toBeFocused();
});

test("T shows a thread taller than the view from its line, right under the bars", async ({
  app,
  page,
  repository,
}) => {
  // As many as show, each as long as shows whole.
  const comments = Array.from({ length: 5 }, (_, at) =>
    threadComment({
      id: `c${at + 1}`,
      author: "grace",
      body: Array.from({ length: 10 }, () => "Why?").join("\n\n"),
    }),
  );

  changeAAndB(repository);
  await answerGitHub(page, [{ thread: threadBy("grace", { comments }), place: onSide("new", 5) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(async () => {
    const bar = await box(hunkBar(page, "a.txt"));
    const { y, height } = await box(line(page, "delta"));
    const thread = await box(threadOf(page, "grace"));

    expect(y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(y).toBeLessThan(bar.y + bar.height + 10);
    expect(thread.y).toBeGreaterThanOrEqual(y + height);
    expect(thread.y).toBeLessThan(y + height + 10);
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
    /^(?:↩|Enter) ReplyD ResolveG Send to agentA ReviewV Reviewed(?:⌥↓ ⌥↑|Alt\+↓ Alt\+↑) FileEsc LinesO GitHub/u,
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
  await answerWith(page, "Backspace");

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

test("O opens the thread with focus on GitHub, under its line and in the Pull request tab", async ({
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

  await page.keyboard.press("p");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(threadRow(page, "grace")).toBeFocused();

  expect(await openedBy(page, pressO)).toBe(`${pullPage}#discussion_grace`);
});
