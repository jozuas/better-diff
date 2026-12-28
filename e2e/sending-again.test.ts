import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { agentItem, agentMenu, changeA } from "./review";
import { answerGitHub, noteField, threadOf } from "./threads";

// Opens the menu of agents with G on the thread, which has the agent highlighted.
async function openOn(page: Page, thread: string, highlighted: string): Promise<void> {
  await threadOf(page, thread).focus();
  await page.keyboard.press("g");
  await expect(agentItem(page, highlighted)).toBeVisible();

  const id = await agentItem(page, highlighted).getAttribute("id");

  await expect(noteField(page)).toHaveAttribute("aria-activedescendant", String(id));
  await expect(noteField(page)).toBeFocused();
}

test("G and Enter send a thread on to the agent it was last sent to, whose row says how far it's got, wherever that's listed, and another thread to the first", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const builder = await agents.start("Builder");
  const reviewer = await agents.start("Reviewer");

  await send(page, "grace", "Builder", "Work");
  await expect(threadOf(page, "grace")).toContainText("With Builder");
  await openOn(page, "grace", "Builder");

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Reviewer(?!.*it$)/u,
    /^BuilderWorking · has it$/u,
    /^New agent/u,
  ]);

  await page.keyboard.press("Escape");
  await openOn(page, "linus", "Reviewer");
  await page.keyboard.press("Enter");

  await expect.poll(reviewer.sent).toHaveLength(1);

  builder.finish();
  await expect(threadOf(page, "grace")).toContainText("Builder finished", { timeout: 15_000 });
  await openOn(page, "grace", "Builder");

  await expect(agentItem(page, "Builder")).toHaveText(/ · finished it$/u);

  await page.keyboard.press("Enter");

  await expect.poll(builder.sent).toHaveLength(2);
  expect(reviewer.sent()).toHaveLength(1);
});
