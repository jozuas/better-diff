import type { Locator } from "@playwright/test";

import { expect, test } from "./fixtures";
import { box, openFile } from "./panel";
import { changeA, comment, pending } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onLine,
  onSide,
  pendingReply,
  reply,
  showPull,
  threadBy,
  threadOf,
} from "./threads";

// A window that leaves the diff 300 pixels beside the sidebars.
const narrow = { width: 900, height: 900 };

// Deletes what's in the card with two presses of the pointer in the same place, the second on a question
// that shows whole in the card.
async function deleteInPlace(card: Locator, name: string): Promise<void> {
  const page = card.page();

  await buttonIn(card, name).scrollIntoViewIfNeeded();

  const { x, y, width, height } = await box(buttonIn(card, name));

  await page.mouse.click(x + width / 2, y + height / 2);

  const asked = await box(buttonIn(card, "Confirm delete?"));
  const around = await box(card);

  expect(asked.x).toBeGreaterThanOrEqual(around.x);
  expect(asked.x + asked.width).toBeLessThanOrEqual(around.x + around.width);

  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(card).toHaveCount(0);
}

test("where the diff's narrow, what deleting a reply or a comment asks still shows whole, under the pointer that pressed it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");
  await reply(page, "grace", "And so is this");
  await comment(page, "delta", "Why this?");
  await page.setViewportSize(narrow);

  await deleteInPlace(pending(page, "Why this?"), "Delete review comment");
  await deleteInPlace(pendingReply(threadOf(page, "grace"), "So it's heard"), "Delete reply");
  await showPull(page);
  await deleteInPlace(pendingReply(listedThread(page, "grace"), "And so is this"), "Delete reply");
});

test("where the diff's narrow, a folded thread cuts short who resolved it, beside its link, which nothing's over", async ({
  app,
  page,
  repository,
}) => {
  const resolvedBy = "margaret-hamilton-of-the-apollo-guidance-computer";

  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace", { isResolved: true, resolvedBy }), place: onSide("new", 3) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await page.setViewportSize(narrow);

  const shown = threadOf(page, "grace");
  const said = await box(shown.getByText(`Resolved by ${resolvedBy}`, { exact: true }));
  const link = await box(shown.getByRole("link", { name: "Open thread on GitHub" }));

  expect(said.width).toBeGreaterThan(0);
  expect(said.x + said.width).toBeLessThanOrEqual(link.x);
});
