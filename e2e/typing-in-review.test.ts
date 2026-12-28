import type { Locator, Page } from "@playwright/test";

import { threadsRead } from "../test/pull-threads";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { confirmButton, onPull, postButton, postQuestion, verdictOption } from "./posting";
import {
  agentItem,
  agentMenu,
  answerWith,
  changeA,
  comment,
  messageBox,
  openReview,
  pending,
  review,
} from "./review";

// The review of one comment on someone else's pull request, open.
async function openPosting(page: Page): Promise<Locator> {
  await comment(page, "BRAVO", "Why uppercase?");

  return openReview(page, 1);
}

test("words typed in the review with focus on its verdict go into its message, and those typed over the question before it's posted too, which they take back", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();

  const opened = await openPosting(page);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(verdictOption(opened, "Approve")).toBeFocused();
  await page.keyboard.type("Looks good");

  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Looks good");

  await postButton(opened, "Approve").focus();
  await page.keyboard.press("Enter");
  await expect(confirmButton(opened, "Approve")).toBeFocused();
  await page.keyboard.type(", and reads well");

  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Looks good, and reads well");
  await expect(postQuestion(opened)).toHaveCount(0);
  expect(pull.posts).toStrictEqual([]);

  await page.keyboard.press("Enter");
  await answerWith(page, "Enter");

  await expect.poll(() => pull.posts).toMatchObject([{ message: "Looks good, and reads well" }]);
});

test("words typed in the review over what asks whether to discard it, or with focus on a comment it lists, go into its message, and discard nothing", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const opened = await openPosting(page);

  await button(page, "Discard review").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Confirm discard?")).toBeFocused();
  await page.keyboard.type("This looks fine to me");

  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("This looks fine to me");
  await expect(button(page, "Discard review")).toBeVisible();

  await pending(opened, "Why uppercase?").focus();
  await page.keyboard.type(" and you");

  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("This looks fine to me and you");
  await expect(pending(opened, "Why uppercase?")).toBeVisible();
});

test("words typed in the menu of agents go into the review's message, and send it to none", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onPull(page, { branch: "main", read: threadsRead({ threads: [], isOwn: true }) });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const reviewer = await agents.start("Reviewer");
  const opened = await openPosting(page);

  await page.keyboard.type("Please");
  await page.keyboard.press("Enter");
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.waitForTimeout(500);
  await page.keyboard.type("do so");

  await expect(agentMenu(page)).toHaveCount(0);
  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Pleasedo so");
  await expect(review(page)).toBeVisible();
  expect(reviewer.sent()).toStrictEqual([]);
});

test("what's typed on after Enter, while the menu of agents is still to open, goes into the review's message, and the menu doesn't open over it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onPull(page, { branch: "main", read: threadsRead({ threads: [], isOwn: true }) });
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const reviewer = await agents.start("Reviewer");
  const opened = await openPosting(page);

  await page.keyboard.type("Please\ndo so");
  await page.waitForTimeout(1000);
  await page.keyboard.type(" now");

  await expect(agentMenu(page)).toHaveCount(0);
  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Pleasedo so now");
  expect(reviewer.sent()).toStrictEqual([]);

  await page.keyboard.press("Enter");

  await expect(agentItem(page, "Reviewer")).toBeFocused();
});
