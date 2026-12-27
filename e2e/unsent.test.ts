import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { agentItem, changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  pendingReply,
  pullIn,
  reply,
  showPull,
  threadOf,
  threadRow,
} from "./threads";

const thread = "Couldn't send the thread: Refused.";
const both = "Couldn't send the 2 threads: Refused.";

// The toast that says so.
function toast(page: Page, said: string) {
  return page.getByRole("alert").filter({ hasText: said });
}

test("a thread that couldn't be sent says why, under its line and on its row, once the toast has gone, until it's sent again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);
  await agents.startRefusing("Refusing");
  await agents.start("Reviewer");
  await send(page, "grace", "Refusing");

  await expect(toast(page, thread)).toBeVisible();
  await expect(toast(page, thread)).toHaveCount(0, { timeout: 10_000 });
  await expect(threadOf(page, "grace")).toContainText(thread);
  await expect(threadOf(page, "grace")).toHaveAccessibleDescription(`“Why grace?” ${thread}`);
  await expect(threadOf(page, "linus")).not.toContainText(thread);

  await showPull(page);

  await expect(listedThread(page, "grace")).toContainText(thread);
  await expect(threadRow(page, "grace")).toHaveAccessibleDescription(thread);

  await send(page, "grace", "Reviewer");

  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await expect(pullIn(page)).not.toContainText(thread);
});

test("threads that couldn't be sent together have why under the button that sends them, and not each, until something else is done with one", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);
  await agents.startRefusing("Refusing");
  await showPull(page);
  await buttonIn(pullIn(page), "Send 2 to agent").click();
  await agentItem(page, "Refusing").click();

  await expect(toast(page, both)).toBeVisible();
  await expect(pullIn(page).getByText(both, { exact: true })).toBeVisible();
  await expect(threadRow(page, "grace")).not.toContainText("Couldn't send");

  await reply(page, "grace", "It's done");

  await expect(pendingReply(listedThread(page, "grace"), "It's done")).toBeVisible();
  await expect(pullIn(page)).not.toContainText("Couldn't send");
});
