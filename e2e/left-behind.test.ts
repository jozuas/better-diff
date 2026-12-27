import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import { clipboardOf, openFile } from "./panel";
import {
  agentMenu,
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
  onLine,
  pendingReply,
  pullRequest,
  pullTab,
  reply,
  threadBy,
  threadOf,
} from "./threads";

const gone = "For #12, which this branch doesn't have now";

// What the review lists under the heading, a reply or a message.
function left(opened: Locator, kind: "Reply" | "Message", heading = gone): Locator {
  return listedUnder(opened, heading).getByRole("group", { name: `${kind} for #12`, exact: true });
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

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await agents.start("Reviewer");

  const opened = await write(page);

  github.give(null);
  await expect(pullTab(page)).toHaveCount(0, { timeout: 15_000 });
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
  await page.keyboard.press("Backspace");
  await expect(left(opened, "Message")).toHaveCount(0);
  await expect(left(opened, "Reply")).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Please look");

  await page.reload();
  await openReview(page, 1);
  await expect(left(review(page), "Reply")).toBeVisible();
  await expect(left(review(page), "Message")).toHaveCount(0);
});

// Opens the panel on the branch's pull request, writes a reply and a message for it, and has the branch
// have it no more, as the page finds once it's loaded again, with the review open.
async function leaveBehind(page: Page, app: App) {
  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();

  const opened = await write(page);

  github.give(null);
  await page.reload();
  await openReview(page, 1);
  await expect(left(opened, "Reply")).toContainText("So it's heard");
  await expect(left(opened, "Message")).toContainText("but for this");

  return { github, opened };
}

test("what's written for a pull request is where it was once the branch has that again", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const { github, opened } = await leaveBehind(page, app);

  github.give(pullRequest);

  await expect(messageBox(opened)).toHaveValue("Good,\n\nbut for this", { timeout: 15_000 });
  await expect(left(opened, "Message")).toHaveCount(0);
  await expect(left(opened, "Reply")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(pendingReply(threadOf(page, "grace"), "So it's heard")).toBeVisible();
});

test("a message left behind stays listed once the branch has its pull request again, where another's been written since", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const { github, opened } = await leaveBehind(page, app);

  await messageBox(opened).fill("Please look");
  github.give(pullRequest);

  await expect(left(opened, "Message", "For #12")).toContainText("but for this", {
    timeout: 15_000,
  });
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
