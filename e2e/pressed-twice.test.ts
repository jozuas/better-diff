import type { Page } from "@playwright/test";

import { threadsRead } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { hunkBar, staged, status } from "./keyboard";
import { button, openFile, selectLines } from "./panel";
import { onPull } from "./posting";
import {
  agentItem,
  agentMenu,
  answerWith,
  changeA,
  comment,
  confirmDelete,
  editor,
  messageBox,
  pending,
  review,
} from "./review";
import { answerGitHub, onLine, pendingReply, reply, threadBy } from "./threads";

// Presses the key as a slip presses it twice, well before what the first press asks can be read.
async function pressTwice(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key);
  await page.keyboard.press(key);
}

test("Escape pressed twice by a slip in a box with something written only asks whether to discard it, which a click then does at once, or Escape later", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "BRAVO");
  await page.keyboard.press("m");
  await page.keyboard.type("Half a thought");
  await pressTwice(page, "Escape");

  await expect(button(page, "Discard draft?")).toBeVisible();
  await expect(editor(page)).toHaveValue("Half a thought");

  await answerWith(page, "Escape");

  await expect(editor(page)).toHaveCount(0);

  await page.keyboard.press("m");
  await page.keyboard.type("Another");
  await page.keyboard.press("Escape");
  await button(page, "Discard draft?").click();

  await expect(editor(page)).toHaveCount(0);
});

test("Backspace pressed twice by a slip on a comment or a reply, or Shift+Backspace in the review, only asks whether to delete it, which a later press then does", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "Renamed it");
  await comment(page, "delta", "Not needed");
  await pendingReply(page, "Renamed it").focus();
  await pressTwice(page, "Backspace");

  await expect(confirmDelete(pendingReply(page, "Renamed it"))).toBeVisible();

  await answerWith(page, "Backspace");

  await expect(pendingReply(page, "Renamed it")).toHaveCount(0);

  await pending(page, "Not needed").focus();
  await pressTwice(page, "Backspace");

  await expect(confirmDelete(pending(page, "Not needed"))).toBeVisible();

  await page.keyboard.press("Escape");
  await page.keyboard.press("a");
  await expect(messageBox(review(page))).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(pending(review(page), "Not needed")).toBeFocused();
  await pressTwice(page, "Shift+Backspace");

  await expect(button(page, "Confirm discard?")).toBeVisible();
  await expect(pending(review(page), "Not needed")).toBeVisible();

  await answerWith(page, "Shift+Backspace");

  await expect(review(page)).toHaveCount(0);
  await expect(pending(page, "Not needed")).toHaveCount(0);
});

test("⌘Enter, or Enter in the message, pressed twice by a slip opens the menu of agents, and sends the review to none until it's pressed later", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onPull(page, { branch: "main", read: threadsRead({ threads: [], isOwn: true }) });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const reviewer = await agents.start("Reviewer");

  await page.keyboard.press("a");
  await expect(messageBox(review(page))).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(pending(review(page), "Why uppercase?")).toBeFocused();
  await pressTwice(page, "ControlOrMeta+Enter");

  await expect(agentItem(page, "Reviewer")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await pressTwice(page, "Enter");

  await expect(agentItem(page, "Reviewer")).toBeFocused();
  expect(reviewer.sent()).toStrictEqual([]);

  await answerWith(page, "Enter");

  await expect.poll(reviewer.sent).toHaveLength(1);
});

test("Enter pressed twice by a slip saves a comment, and stages none of the lines it's on", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "BRAVO");
  await page.keyboard.press("m");
  await page.keyboard.type("Why uppercase?");
  await pressTwice(page, "Enter");

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  expect(status(repository)).toBe(" M a.txt\n");

  await answerWith(page, "Enter");

  await expect.poll(() => staged(repository)).toContain("+BRAVO");
});
