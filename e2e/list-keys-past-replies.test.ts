import type { Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { line } from "./panel";
import { changeAAndB } from "./review";
import {
  answerGitHub,
  onLine,
  onSide,
  pendingReply,
  pullIn,
  replyEditor,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

// Replies with Enter to the thread whose row has focus, which goes back there.
async function replyFromRow(page: Page, author: string, body: string): Promise<void> {
  await page.keyboard.press("Enter");
  await expect(replyEditor(threadOf(page, author))).toBeFocused();
  await page.keyboard.type(body);
  await page.keyboard.press("Enter");
  await expect(threadRow(page, author)).toBeFocused();
}

test("the arrows show each thread, and each reply pending, they reach in the Pull request tab in its diff, from a reply's row as from a thread's", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  writeFile(repository, "c.txt", "new\nTHREE\n");
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 2, "b.txt") },
    { thread: threadBy("ken"), place: onSide("new", 2, "c.txt") },
  ]);
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeInViewport();
  await replyFromRow(page, "grace", "On a");
  await page.keyboard.press("ArrowDown");

  await expect(pendingReply(pullIn(page), "On a")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "linus")).toBeFocused();
  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(line(page, "TWO")).toBeInViewport();

  await replyFromRow(page, "linus", "On b");
  await page.keyboard.press("ArrowDown");

  await expect(pendingReply(pullIn(page), "On b")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "ken")).toBeFocused();
  await expect(threadOf(page, "ken")).toBeInViewport();
  await expect(line(page, "THREE")).toBeInViewport();

  await page.keyboard.press("ArrowUp");

  await expect(pendingReply(pullIn(page), "On b")).toBeFocused();
  await expect(pendingReply(threadOf(page, "linus"), "On b")).toBeInViewport();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");

  await expect(pendingReply(pullIn(page), "On a")).toBeFocused();
  await expect(pendingReply(threadOf(page, "grace"), "On a")).toBeInViewport();
});
