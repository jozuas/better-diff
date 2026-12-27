import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { agentItem, changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  leaveList,
  listedThread,
  noteField,
  onLine,
  onSide,
  pressOnRow,
  sectionOf,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

function threads() {
  return [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("ken"), place: onLine(4) },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ];
}

// Presses it where it is, as a hand does, which takes a moment to let go again.
async function pressAt(button: Locator): Promise<void> {
  await button.click({ delay: 100 });
}

// Resolves the thread from its row, with the pointer.
async function resolveAt(page: Page, author: string): Promise<void> {
  await threadRow(page, author).hover();
  await pressAt(buttonIn(listedThread(page, author), "Resolve thread"));
}

test("a thread resolved from its row stays where it is as the next is pressed, so that the press lands on that, and both are in their section once the pointer's off the tab", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  await app.openPanel();
  await showPull(page);
  await resolveAt(page, "grace");
  await expect(threadRow(page, "grace")).toContainText("Resolved");
  await resolveAt(page, "ken");

  await expect(threadRow(page, "ken")).toContainText("Resolved");
  await expect(sectionOf(page, "UNRESOLVED (3)")).toBeVisible();
  expect(github.asked.map(({ thread }) => thread)).toStrictEqual(["grace", "ken"]);

  await leaveList(page);

  await expect(sectionOf(page, "RESOLVED (1)")).toBeVisible();
  await expect(threadRow(page, "ken")).toBeFocused();
  await expect(sectionOf(page, "UNRESOLVED (2)")).toBeVisible();
});

test("a thread sent from its row stays where it is as the next is pressed, until focus goes to the diff, though the pointer's still there", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await app.openPanel();
  await agents.startWorking("Reviewer");
  await showPull(page);
  await pressOnRow(page, "grace", "Send to agent");
  await noteField(page).fill("Look");
  await agentItem(page, "Reviewer").click();
  await expect(threadRow(page, "grace")).toBeFocused();
  await resolveAt(page, "ken");

  await expect(threadRow(page, "ken")).toContainText("Resolved");
  await expect(sectionOf(page, "WAITING FOR YOU (3)")).toBeVisible();

  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();
  await expect(sectionOf(page, "WITH AGENTS (1)")).toBeVisible();
  await expect(sectionOf(page, "WAITING FOR YOU (1)")).toBeVisible();
});
