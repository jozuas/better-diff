import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { cutting } from "./messages";
import { button, clipboardOf, line, openFile } from "./panel";
import {
  agentMenu,
  answerWith,
  changeA,
  comment,
  confirmDelete,
  deleteComment,
  editor,
  listedUnder,
  messageBox,
  openReview,
  pending,
  review,
  sendButton,
  unfinished,
} from "./review";
import { reviewedBox } from "./reviewed";
import { buttonIn } from "./threads";

// Long enough for Paseo to connect to the host again, which it tries less often the longer it can't, and
// for what's written meanwhile to be sent. A page says what came of that as it connects, before it's
// sent, and not for long, so look for what it says first.
const reconnecting = { timeout: 30_000 };

// The message that the review lists as also written in another window.
function late(opened: Locator): Locator {
  return listedUnder(opened, "Also written in another window").getByRole("group", {
    name: "Message written in another window",
    exact: true,
  });
}

test("a message typed on a client that can't reach the host is kept under one typed on another meanwhile, to use instead, copy or delete, which it says there, and isn't sent with the review", async ({
  agents,
  app,
  context,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  changeA(repository);

  const connection = await cutting(other);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await otherDevice.app.openPanel();
  await agents.start("Reviewer");

  const opened = await openReview(page, 1);
  const there = await openReview(other, 1);

  await messageBox(opened).fill("Thanks.");
  await expect(messageBox(there)).toHaveValue("Thanks.");

  await connection.cut();
  await messageBox(there).fill("Thanks, from the train.");
  await messageBox(opened).fill("Thanks. Three things.");
  connection.mend();

  await expect(
    other.getByText("Your message is kept under the review's: another was written meanwhile."),
  ).toBeVisible(reconnecting);
  await expect(late(opened)).toContainText("Thanks, from the train.", reconnecting);
  await expect(late(there)).toContainText("Thanks, from the train.");
  await expect(messageBox(opened)).toHaveValue("Thanks. Three things.");
  await expect(messageBox(there)).toHaveValue("Thanks. Three things.");

  await sendButton(opened).click();
  await expect(agentMenu(page)).toHaveAccessibleDescription(
    "What's also written in another window isn't part of it",
  );
  await page.keyboard.press("Escape");
  await expect(agentMenu(page)).toHaveCount(0);

  await messageBox(opened).press("ArrowDown");
  await expect(late(opened)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(messageBox(opened)).toBeFocused();
  await expect(messageBox(opened)).toHaveValue("Thanks, from the train.");
  await expect(messageBox(there)).toHaveValue("Thanks, from the train.");
  await expect(late(there)).toContainText("Thanks. Three things.");

  await late(opened).getByRole("button", { name: "Copy message", exact: true }).click();
  await expect.poll(clipboardOf(page)).toBe("Thanks. Three things.");

  await messageBox(opened).press("ArrowDown");
  await page.keyboard.press("Backspace");
  await expect(confirmDelete(late(opened))).toBeVisible();
  await answerWith(page, "Backspace");
  await expect(late(opened)).toHaveCount(0);
  await expect(late(there)).toHaveCount(0);
  await expect(messageBox(there)).toHaveValue("Thanks, from the train.");
});

test("a message typed on a client that can't reach the host stays, though Paseo reloads there, and another's typed elsewhere before it's back", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);

  const connection = await cutting(other);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await otherDevice.app.openPanel();
  await messageBox(await openReview(other, 1)).fill("Thanks.");

  const opened = await openReview(page, 1);

  await expect(messageBox(opened)).toHaveValue("Thanks.");
  await connection.cut();
  await messageBox(review(other)).fill("Thanks, from the train.");
  await messageBox(opened).fill("Thanks. Three things.");
  connection.mend();
  await other.reload();

  await expect(late(opened)).toContainText("Thanks, from the train.", reconnecting);
  await expect(messageBox(opened)).toHaveValue("Thanks. Three things.");
  await expect(late(await openReview(other, 1))).toContainText("Thanks, from the train.");
});

// Edits the pending comment there, which it says once it's saved.
async function edit(page: Page, said: string, body: string): Promise<void> {
  await buttonIn(pending(page, said), "Edit review comment").click();
  await editor(page).fill(body);
  await button(page, "Save review comment").click();
  await expect(pending(page, body)).toBeVisible();
}

test("an edit saved on a client that can't reach the host is kept beside the comment, unfinished, where that's edited on another meanwhile, which it says there, and one deleted there that has been stays", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);

  const connection = await cutting(other);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Is it needed?");
  await otherDevice.app.openPanel();
  await openFile(other, "MODIFIED FILES (1)", "a.txt");
  await expect(pending(other, "Is it needed?")).toBeVisible();

  await connection.cut();
  await edit(other, "Why uppercase?", "Why uppercase, and not lowercase?");
  await deleteComment(pending(other, "Is it needed?"));
  await expect(pending(other, "Is it needed?")).toHaveCount(0);
  await edit(page, "Why uppercase?", "Why loud?");
  await edit(page, "Is it needed?", "Is it needed here?");
  connection.mend();

  await expect(
    other.getByText("Your edit is kept, unfinished: the comment was edited meanwhile."),
  ).toBeVisible(reconnecting);
  await expect(unfinished(page, "Why uppercase, and not lowercase?")).toBeVisible(reconnecting);
  await expect(pending(page, "Why loud?")).toBeVisible();
  await expect(pending(page, "Is it needed here?")).toBeVisible();
  await expect(unfinished(other, "Why uppercase, and not lowercase?")).toBeVisible();
  await expect(pending(other, "Why loud?")).toBeVisible();
  await expect(pending(other, "Is it needed here?")).toBeVisible();
});

test("a file unmarked on a client that can't reach the host stays marked where it's been marked again on another meanwhile, as it changed", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);

  const connection = await cutting(other);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await otherDevice.app.openPanel();
  await openFile(other, "MODIFIED FILES (1)", "a.txt");
  await expect(reviewedBox(other, "MODIFIED a.txt")).toBeChecked();

  await connection.cut();
  await reviewedBox(other, "MODIFIED a.txt").click();
  await expect(reviewedBox(other, "MODIFIED a.txt")).not.toBeChecked();
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO!\ncharlie\ndelta\n");
  await expect(line(page, "BRAVO!")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).not.toBeChecked();
  await reviewedBox(page, "MODIFIED a.txt").click();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  connection.mend();

  await expect(reviewedBox(other, "MODIFIED a.txt")).toBeChecked(reconnecting);
  await expect(line(other, "BRAVO!")).toBeVisible();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
});
