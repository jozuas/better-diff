import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { hint } from "./keyboard";
import { button } from "./panel";
import { changeA } from "./review";
import { answerGitHub, showPull, standingAt, threadOf, threadRow } from "./threads";

// What opens the agent that needs permission, there.
function opens(shown: Locator): Locator {
  return shown.getByRole("link", { name: "Open Reviewer", exact: true });
}

// What the agent that needs permission is given it with, in its tab.
function accept(page: Page): Locator {
  return page.getByRole("button", { name: "Accept" });
}

// Expects the agent's tab to show, in place of the panel's, and shows that again.
async function backFromAgent(page: Page): Promise<void> {
  await expect(accept(page)).toBeVisible();
  await button(page, "Better Diff").click();
  await expect(accept(page)).toBeHidden();
}

// Opens it with a press on what says something of it, there, and comes back.
async function openByPress(page: Page, shown: Locator): Promise<void> {
  await opens(shown).click();
  await backFromAgent(page);
}

// Opens it with the key, with focus on what says something of it, and comes back to that.
async function openByKey(page: Page, shown: Locator): Promise<void> {
  await shown.focus();
  await expect(hint(page, "W", "Open agent")).toBeVisible();
  await page.keyboard.press("w");
  await backFromAgent(page);
  await expect(shown).toBeFocused();
}

test("pressing what a thread, its row or the bar under the diff says of the agent it was sent to opens that agent, as W does with focus on the thread or its row, though another agent has been sent it since, as long as that one needs permission", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const asks = "#12, Reviewer needs permission, 2 waiting for you, Thread 1 of 2";

  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await agents.start("Reviewer");
  await agents.start("Linter");
  await showPull(page);
  await threadRow(page, "linus").focus();
  await expect(hint(page, "W", "Open agent")).toHaveCount(0);
  await send(page, "grace", "Reviewer", "Ask");
  await expect(standingAt(page, asks)).toBeVisible({ timeout: 15_000 });

  await openByPress(page, threadOf(page, "grace"));
  await openByPress(page, threadRow(page, "grace"));
  await openByPress(page, standingAt(page, asks));

  await send(page, "grace", "Linter");
  await expect(threadRow(page, "grace")).toContainText(
    /Linter finished·Just now·Reviewer needs permission/u,
    { timeout: 15_000 },
  );

  await openByKey(page, threadOf(page, "grace"));
  await openByKey(page, threadRow(page, "grace"));

  await page.keyboard.press("w");
  await accept(page).click();
  await button(page, "Better Diff").click();

  await expect(threadRow(page, "grace")).not.toContainText("Reviewer", { timeout: 15_000 });
});
