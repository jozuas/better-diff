import type { Locator, Page } from "@playwright/test";

import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import { clipboardOf } from "./panel";
import { confirmButton, onPull, postButton, postQuestion } from "./posting";
import type { OnPull } from "./posting";
import {
  agentItem,
  answerWith,
  comment,
  confirmDelete,
  listedUnder,
  openReview,
  pending,
  restoreButton,
  review,
} from "./review";
import { buttonIn } from "./threads";

// What the review lists of comments for #12, while the branch has another.
function elsewhere(page: Page): Locator {
  return listedUnder(review(page), "For #12, which this branch doesn't have now").getByRole(
    "group",
    { name: "Comment for #12", exact: true },
  );
}

// Has Paseo give the pull request with the number from now on, and the page's ten seconds until it asks for
// it next be over.
async function give(page: Page, pull: OnPull, number: number): Promise<void> {
  pull.give({ number });
  await page.clock.fastForward(10_000);
}

// Opens the panel on #12, comments on a line of it, and has the branch have #13 instead.
async function commented(page: Page, pull: OnPull, open: () => Promise<void>): Promise<void> {
  await page.clock.install();
  await open();
  await comment(page, "BRAVO", "Why uppercase?");
  await expect(pending(page, "Why uppercase?")).not.toContainText("For #12");
  await give(page, pull, 13);
  await expect(pending(page, "Why uppercase?")).toContainText("For #12");
}

test("a comment written on a pull request isn't in the review of another the branch has since, nor posted with it, but is listed for its own, and is in the review once the branch has that again", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await commented(page, pull, app.openPanel);
  await comment(page, "delta", "Is it used?");
  await expect(pending(page, "Is it used?")).not.toContainText("For #");

  const opened = await openReview(page, 2);

  await expect(opened).toContainText("REVIEW OF #13 \u00B7 1 comment");
  await expect(pending(opened, "Is it used?")).toBeVisible();
  await expect(pending(opened, "Why uppercase?")).toHaveCount(0);
  await expect(elsewhere(page)).toContainText("Comment on a.txt:3");
  await expect(elsewhere(page)).toContainText("Why uppercase?");

  await postButton(opened).click();
  await expect(postQuestion(opened)).toContainText("Post 1 comment to octo/sample #13, as ada?");
  await expect(postQuestion(opened)).toContainText("What's listed for #12 isn't part of it");
  await confirmButton(opened).click();
  await expect(opened).toBeHidden();
  expect(pull.posts.map(({ comments }) => comments)).toMatchObject([
    [{ comment: { body: "Is it used?" } }],
  ]);

  await give(page, pull, 12);
  await expect(pending(page, "Why uppercase?")).not.toContainText("For #12");
  await page.reload();
  await page.getByRole("button", { name: /^Review \(/u }).click();
  await expect(pending(review(page), "Why uppercase?")).toBeVisible();
  await expect(elsewhere(page)).toHaveCount(0);
});

test("G on a comment listed for another pull request than the branch has sends it to an agent, by itself, who's told where it was written, and it's listed there again once that's taken back", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await commented(page, pull, app.openPanel);

  const reviewer = await agents.start("Reviewer");

  await openReview(page, 1);
  await elsewhere(page).focus();
  await expect(hint(page, "G", "Send to agent")).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.getByText("Send a.txt:3 to", { exact: true })).toBeVisible();
  await expect(page.getByText("Taken out of what's for #12", { exact: true })).toBeVisible();
  await agentItem(page, "Reviewer").click();

  await expect.poll(reviewer.sent).toMatchObject([
    [
      {
        type: "text",
        text: "Please look into my review comment below, written on another pull request than this branch has, #12. Change files only if I've asked you to.",
      },
      { comments: [{ body: "Why uppercase?" }] },
    ],
  ]);
  await expect(elsewhere(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await restoreButton(page).click();
  await openReview(page, 1);
  await expect(elsewhere(page)).toContainText("Why uppercase?");
});

test("a comment listed for another pull request than the branch has is copied, moved to the branch's, where focus stays on it, and deleted", async ({
  app,
  context,
  page,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  commitTwice(repository);

  const pull = await onPull(page);

  await commented(page, pull, app.openPanel);
  await comment(page, "delta", "Is it used?");

  const opened = await openReview(page, 2);

  await elsewhere(page).focus();
  await page.keyboard.press("Enter");
  await expect(elsewhere(page)).toContainText("Copied");
  await expect.poll(clipboardOf(page)).toBe("Why uppercase?");

  await buttonIn(elsewhere(page), "Move to #13").click();
  await expect(elsewhere(page)).toHaveCount(0);
  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(opened).toContainText("REVIEW OF #13 \u00B7 2 comments");

  await give(page, pull, 12);

  const later = listedUnder(opened, "For #13, which this branch doesn't have now").getByRole(
    "group",
    { name: "Comment for #13", exact: true },
  );

  await expect(later).toHaveCount(2);
  await later.first().focus();
  await page.keyboard.press("Backspace");
  await expect(confirmDelete(later.first())).toBeVisible();
  await answerWith(page, "Backspace");
  await expect(later).toHaveCount(1);
  await expect(later).toBeFocused();
});
