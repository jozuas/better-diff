import type { Locator, Page } from "@playwright/test";

import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import { button, openFile } from "./panel";
import { onPull } from "./posting";
import {
  agentItem,
  agentMenu,
  changeA,
  comment,
  messageBox,
  openReview,
  pending,
  prompt,
  restoreButton,
  sendButton,
} from "./review";
import { noteField } from "./threads";

// The pending comment's button that sends it to an agent, by itself.
function sendAlone(shown: Locator): Locator {
  return shown.getByRole("button", { name: "Send review comment to agent", exact: true });
}

// Comments on two lines of a.txt, and writes the review a message.
async function reviewed(page: Page): Promise<void> {
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 2);

  await messageBox(opened).fill("Nearly there.");
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
}

test("G on a pending comment sends it to an agent by itself, with a note, and the others and the message stay, until U takes it back", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reviewed(page);
  await pending(page, "Why uppercase?").focus();
  await expect(hint(page, "G", "Send to agent")).toBeVisible();
  await page.keyboard.press("g");
  await expect(noteField(page)).toBeFocused();
  await expect(page.getByText("Send a.txt:3 to", { exact: true })).toBeVisible();
  await expect(agentItem(page, "Reviewer")).toBeVisible();
  await expect(page.getByText(/your review of/u)).toHaveCount(0);
  await page.keyboard.type("Is it a constant?");
  await page.keyboard.press("Enter");

  await expect(page.getByText("Comment sent to Reviewer.", { exact: true })).toBeVisible();
  expect(reviewer.sent()).toMatchObject([
    [{ type: "text", text: "Is it a constant?" }, { comments: [{ body: "Why uppercase?" }] }],
  ]);
  await expect(pending(page, "Why uppercase?")).toHaveCount(0);
  await expect(pending(page, "Not needed")).toBeVisible();
  await expect(restoreButton(page)).toHaveAccessibleName("Restore comment sent to Reviewer");

  // Once what's typed on after a note does something again.
  await page.waitForTimeout(600);
  await page.keyboard.press("u");

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(restoreButton(page)).toHaveCount(0);
  await expect(messageBox(await openReview(page, 2))).toHaveValue("Nearly there.");
});

test("a note to an agent on a comment stays as its menu's closed, and focus goes back to the comment, and without one, the agent's asked what a review without a message asks", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await sendAlone(pending(page, "Why uppercase?")).click();
  await page.keyboard.type("Hm");
  await page.keyboard.press("Escape");

  await expect(noteField(page)).toHaveCount(0);
  await expect(pending(page, "Why uppercase?")).toBeFocused();

  await sendAlone(pending(page, "Why uppercase?")).click();
  await expect(noteField(page)).toHaveValue("Hm");
  await noteField(page).fill("");
  await agentItem(page, "Reviewer").click();

  await expect.poll(reviewer.sent).toMatchObject([[prompt, { comments: [{}] }]]);
  await expect(button(page, "Review (1)")).toHaveCount(0);
});

test("on someone else's pull request, the menus say over their agents that what's sent to one leaves the review of it, and the agent's told whose it is after the note", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  await onPull(page);
  await app.openPanel();
  await reviewed(page);

  const reviewer = await agents.start("Reviewer");

  await sendAlone(pending(page, "Not needed")).click();

  await expect(page.getByText("Send a.txt:5 to", { exact: true })).toBeVisible();
  await expect(page.getByText("Taken out of your review of #12", { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await sendButton(await openReview(page, 2)).click();

  await expect(agentMenu(page)).toHaveAccessibleDescription(
    "Send 2 comments to Taken out of your review of #12 With your message to #12",
  );

  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await sendAlone(pending(page, "Not needed")).click();
  await page.keyboard.type("Is it so?");
  await page.keyboard.press("Enter");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      {
        text: "Is it so?\n\nThis is about my review comment below, on someone else's pull request, #12. Change files only if I've asked you to.",
      },
      { comments: [{ body: "Not needed" }] },
    ],
  ]);
});
