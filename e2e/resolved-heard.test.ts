import type { Page } from "@playwright/test";

import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { changeA } from "./review";
import {
  answerGitHub,
  leaveList,
  onLine,
  pressOnRow,
  pullIn,
  pullTab,
  reply,
  sectionOf,
  showPull,
  standingAt,
  threadBy,
  threadRow,
} from "./threads";

// Something else grace says in a thread.
function more(id: string, body: string, written: number) {
  return threadComment({ id, author: "grace", body, written });
}

// Expects grace's thread, alone, to wait for the viewer, though it's resolved.
async function expectWaiting(page: Page): Promise<void> {
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12, 1 waiting for you");
  await expect(standingAt(page, "#12, 1 waiting for you")).toBeVisible();
  await showPull(page);
  await expect(
    pullIn(page).getByRole("list", { name: "WAITING FOR YOU (1)", exact: true }),
  ).toContainText("Resolved");
  await expect(threadRow(page, "grace")).toHaveAccessibleName(/, new, Resolved$/u);
}

test("a thread the viewer has resolved here waits for them again, marked Resolved, once someone else writes in it, until they've answered", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const thread = threadBy("grace");
  const github = await answerGitHub(page, [{ thread, place: onLine(2) }]);

  await app.openPanel();
  await showPull(page);
  await pressOnRow(page, "grace", "Resolve thread");
  await expect(standingAt(page, "#12, 1 thread resolved")).toBeVisible();
  await leaveList(page);
  await sectionOf(page, "UNRESOLVED (1)").focus();
  await expect(sectionOf(page, "RESOLVED (1)")).toBeVisible();

  github.threads = [{ ...thread, comments: [...thread.comments, more("c2", "Not so", 1)] }];
  await page.reload();
  await expectWaiting(page);
  await threadRow(page, "grace").focus();
  await sectionOf(page, "WAITING FOR YOU (1)").focus();
  await expectWaiting(page);

  await threadRow(page, "grace").click();
  await reply(page, "grace", "It is");

  await expect(standingAt(page, "#12, 1 thread resolved")).toBeVisible();
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12");
});

test("what someone else has written in a thread the viewer resolved on GitHub's page is new in RESOLVED, until they've been on it, and from then on, it waits for them", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const thread = threadBy("grace", { isResolved: true, resolvedBy: "ada" });
  const comments = [...thread.comments, more("c2", "Not so", 1)];
  const github = await answerGitHub(page, [{ thread: { ...thread, comments }, place: onLine(2) }]);

  await app.openPanel();
  await showPull(page);
  await expect(standingAt(page, "#12, 1 thread resolved")).toBeVisible();
  await sectionOf(page, "RESOLVED (1) · 1 new").click();
  await threadRow(page, "grace").focus();
  await leaveList(page);
  await sectionOf(page, "RESOLVED (1) · 1 new").focus();
  await expect(sectionOf(page, "RESOLVED (1)")).toBeVisible();

  github.threads = [{ ...thread, comments: [...comments, more("c3", "Look again", 2)] }];
  await page.reload();
  await expectWaiting(page);
});
