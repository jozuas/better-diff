import type { Locator, Page } from "@playwright/test";

import type { PullRequest } from "../shared/pull-request";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { clipboardOf, openFile } from "./panel";
import { confirmButton, onPull, openEmptyReview, postQuestion } from "./posting";
import {
  agentMenu,
  answerWith,
  changeA,
  confirmDelete,
  listedUnder,
  messageBox,
  openReview,
  review,
  sendButton,
} from "./review";
import {
  answerGitHub,
  answerThreads,
  onLine,
  pendingReply,
  pullRequest,
  pullTab,
  reply,
  threadBy,
  threadOf,
} from "./threads";
import type { ThreadsInPage } from "./threads";

const gone = "For #12, which this branch doesn't have now";

// What the review lists under the heading, a reply or a message.
function left(opened: Locator, kind: "Reply" | "Message", heading = gone): Locator {
  return listedUnder(opened, heading).getByRole("group", { name: `${kind} for #12`, exact: true });
}

// Has Paseo give the pull request from now on, or none, and the page's ten seconds until it asks for it
// next be over.
async function give(page: Page, github: ThreadsInPage, pull: PullRequest | null): Promise<void> {
  github.give(pull);
  await page.clock.fastForward(10_000);
}

// Writes a reply to a thread of the branch's pull request, once the panel's open, and a message for it.
async function write(page: Page): Promise<Locator> {
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");

  const opened = await openReview(page, 1);

  await messageBox(opened).fill("Good,\n\nbut for this");
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);

  return opened;
}

test("what's written for a pull request the branch doesn't have any more is listed in the review, to copy or delete, beside a message for an agent, which it isn't sent with", async ({
  agents,
  app,
  context,
  page,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  changeA(repository);
  await page.clock.install();

  const github = await answerThreads(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await agents.start("Reviewer");

  const opened = await write(page);

  await give(page, github, null);
  await expect(pullTab(page)).toHaveCount(0);
  await openReview(page, 1);

  await expect(left(opened, "Reply")).toContainText("So it's heard");
  await expect(left(opened, "Message")).toContainText("Good,\n\nbut for this");
  await expect(messageBox(opened)).toHaveValue("");
  await expect(messageBox(opened)).toHaveAccessibleName("Message for the agent");
  await expect(sendButton(opened)).toBeDisabled();

  await page.keyboard.type("Please look");
  await page.keyboard.press("Enter");
  await expect(agentMenu(page)).toHaveCount(0);
  await expect(left(opened, "Message")).toContainText("but for this");

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(left(opened, "Message")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(left(opened, "Message")).toContainText("Copied");
  await expect.poll(clipboardOf(page)).toBe("Good,\n\nbut for this");

  await page.keyboard.press("Backspace");
  await expect(confirmDelete(left(opened, "Message"))).toBeVisible();
  await answerWith(page, "Backspace");
  await expect(left(opened, "Message")).toHaveCount(0);
  await expect(left(opened, "Reply")).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Please look");

  await page.reload();
  await openReview(page, 1);
  await expect(left(review(page), "Reply")).toBeVisible();
  await expect(left(review(page), "Message")).toHaveCount(0);
});

test("what's written for a pull request is where it was once the branch has that again, though the message only where another hasn't been written since", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await page.clock.install();

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();

  const opened = await write(page);

  await give(page, github, null);
  await expect(pullTab(page)).toHaveCount(0);
  await give(page, github, pullRequest);
  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeVisible();
  await openReview(page, 1);
  await expect(messageBox(opened)).toHaveValue("Good,\n\nbut for this");
  await expect(left(opened, "Reply")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await give(page, github, null);
  await expect(pullTab(page)).toHaveCount(0);
  await openReview(page, 1);
  await messageBox(opened).fill("Please look");
  await give(page, github, pullRequest);

  await expect(left(opened, "Message", "For #12")).toContainText("but for this");
  await expect(messageBox(opened)).toHaveValue("Please look");
  await expect(left(opened, "Reply")).toHaveCount(0);
});

test("discarding a review leaves what was written for another pull request", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();

  const opened = await write(page);

  github.give(null);
  await expect(pullTab(page)).toHaveCount(0, { timeout: 15_000 });
  await openReview(page, 1);
  await messageBox(opened).fill("Please look");
  await opened.getByRole("button", { name: "Discard review", exact: true }).click();
  await opened.getByRole("button", { name: "Confirm discard?", exact: true }).click();
  await expect(opened).toHaveCount(0);

  await openReview(page, 1);
  await expect(messageBox(opened)).toHaveValue("");
  await expect(left(opened, "Reply")).toBeVisible();
  await expect(left(opened, "Message")).toContainText("but for this");
});

test("a message that's being typed stays for the pull request it was begun for, though the branch comes to have another, until its box is left, and is back in it, to be posted, once the branch has that again", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await page.clock.install();
  await app.openPanel();

  const opened = await openEmptyReview(page);
  const box = messageBox(opened);

  async function giveNumber(number: number): Promise<void> {
    pull.give({ number });
    await page.clock.fastForward(10_000);
    await expect(opened).toContainText(`REVIEW OF #${number}`);
  }

  await page.keyboard.type("Good to ");
  await giveNumber(13);
  await page.keyboard.type("go");
  await expect(box).toHaveValue("Good to go");
  await expect(box).toHaveAccessibleName("Message for pull request #12");

  await page.keyboard.press("ArrowDown");
  await expect(left(opened, "Message")).toContainText("Good to go");
  await expect(box).toHaveValue("");
  await expect(box).toHaveAccessibleName("Message for pull request #13");

  await box.fill("Into next too?");
  await page.keyboard.press("ArrowDown");
  await giveNumber(12);
  await expect(box).toHaveValue("Good to go");
  await expect(listedUnder(opened, "For #13, which this branch doesn't have now")).toContainText(
    "Into next too?",
  );

  await box.press("Enter");
  await expect(postQuestion(opened)).toContainText("What's listed for #13 isn't part of it");
  await confirmButton(opened).click();
  await expect(opened).toBeHidden();
  expect(pull.posts).toMatchObject([{ message: "Good to go", pullRequest: { number: 12 } }]);
});
