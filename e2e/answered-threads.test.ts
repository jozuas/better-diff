import type { Page } from "@playwright/test";

import { threadComment } from "../test/pull-threads";
import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { button } from "./panel";
import { changeA } from "./review";
import {
  answerGitHub,
  answerThreads,
  buttonIn,
  listedThread,
  pendingReply,
  pullIn,
  pullTab,
  reply,
  replyEditor,
  sectionOf,
  showPull,
  standingAt,
  threadBy,
  threadOf,
  threadRow,
  unfinishedReply,
} from "./threads";

// Moves focus from a thread to its file in the sidebar, as while it's on one that's unresolved, the bar
// under the diff says which of them that is.
async function leaveThread(page: Page): Promise<void> {
  await page.keyboard.press("f");
  await expect(button(page, "a.txt")).toBeFocused();
}

test("on the viewer's own pull request, a thread they've answered in a reply that's pending no longer waits for them, nor goes to an agent with the rest, until someone else has written since", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerThreads(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await agents.start("Reviewer");
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();
  await reply(page, "grace", "It's done");
  await leaveThread(page);

  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12, 1 waiting for you");

  await showPull(page);

  await expect(sectionOf(page, "UNRESOLVED (1)")).toBeVisible();
  await expect(pendingReply(listedThread(page, "grace"), "It's done")).toBeVisible();

  await expect(buttonIn(pullIn(page), "Send 1 to agent")).toBeVisible();

  const again = threadComment({ id: "c9", author: "grace", body: "Really?" });

  github.threads = [
    threadBy("grace", { comments: [...threadBy("grace").comments, again] }),
    threadBy("linus"),
  ];
  await page.reload();

  await expect(pendingReply(listedThread(page, "grace"), "It's done")).toBeVisible();
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();
  await expect(buttonIn(pullIn(page), "Send 2 to agent")).toBeVisible();
});

test("a thread sent to an agent goes with the reply that's pending to it, as the user's, and is theirs to look at once the agent's finished, until they reply again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await reply(page, "grace", "I'd keep it");
  await send(page, "grace", "Reviewer");

  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(reviewer.sent()).toMatchObject([
    [
      {
        text: expect.stringContaining(
          "\n\n> Why grace?\n\nBy me, not posted yet:\n\n> I'd keep it\n\n",
        ),
      },
    ],
  ]);
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await leaveThread(page);
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();

  await reply(page, "grace", "It's kept");
  await leaveThread(page);

  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished");
});

test("a reply set aside unfinished leaves its thread waiting for the viewer, until it's finished", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await reply(page, "grace", "It's done");
  await leaveThread(page);
  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();

  const grace = threadOf(page, "grace");

  await buttonIn(pendingReply(grace, "It's done"), "Edit reply").click();
  await replyEditor(page).fill("It's done, but");
  await buttonIn(threadOf(page, "linus"), "Reply to thread").click();

  await expect(unfinishedReply(grace, "It's done, but")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(threadOf(page, "linus")).toBeFocused();
  await leaveThread(page);
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();

  await buttonIn(unfinishedReply(grace, "It's done, but"), "Edit reply").click();
  await buttonIn(grace, "Save reply").click();

  await expect(pendingReply(grace, "It's done, but")).toBeVisible();
  await leaveThread(page);
  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();
});

test("a thread an agent failed at goes to an agent with the rest until the viewer has answered it, though in a reply that's pending", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await agents.start("Reviewer");
  await send(page, "grace", "Reviewer", "Fail");
  await showPull(page);

  await expect(threadRow(page, "grace")).toContainText("Reviewer failed", { timeout: 15_000 });
  await expect(buttonIn(pullIn(page), "Send 2 to agent")).toBeVisible();

  await reply(page, "grace", "I'll do it");

  await expect(buttonIn(pullIn(page), "Send 1 to agent")).toBeVisible();
  await expect(threadRow(page, "grace")).toContainText("Reviewer failed");
});
