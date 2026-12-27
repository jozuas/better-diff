import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { hint } from "./keyboard";
import { button, openFile } from "./panel";
import { confirmButton, onPull, openEmptyReview, postButton, verdictOption } from "./posting";
import {
  changeA,
  comment,
  editor,
  messageBox,
  openReview,
  pending,
  restoreButton,
  review,
  sendTo,
  startComment,
} from "./review";

test("once a review's sent, until another comment's started, what restores it, by whom it went to, makes its comments pending again, with the message it was sent with, so it can be sent to another agent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const reviewer = await agents.start("Reviewer");
  const second = await agents.start("Second");
  const opened = await openReview(page, 2);

  await messageBox(opened).fill("Fix these.");
  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(review(page)).toBeHidden();
  await expect(button(page, "Review (2)")).toBeHidden();
  await expect(restoreButton(page)).toHaveAccessibleName("Restore review sent to Reviewer");

  await restoreButton(page).click();

  await expect(restoreButton(page)).toBeHidden();
  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(pending(page, "Not needed")).toBeVisible();

  const reopened = await openReview(page, 2);

  await expect(messageBox(reopened)).toHaveValue("Fix these.");

  await sendTo(page, reopened, "Second");

  await expect
    .poll(second.sent)
    .toMatchObject([
      [
        { type: "text", text: "Fix these." },
        { comments: [{ body: "Why uppercase?" }, { body: "Not needed" }] },
      ],
    ]);
  expect(reviewer.sent()).toHaveLength(1);

  await startComment(page, "charlie");

  await expect(editor(page)).toBeVisible();
  await expect(restoreButton(page)).toBeHidden();
});

test("a review restored makes its comments pending again but for those that say what one pending already says on the same lines, as one another client made since", async ({
  agents,
  app,
  page,
  otherDevice,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  // Before an agent is started, which the workspace shows in Better Diff's place.
  await otherDevice.app.openPanel();
  await openFile(other, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");
  await agents.start("Reviewer");
  await sendTo(page, await openReview(page, 2), "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();

  await comment(other, "BRAVO", "Why uppercase?");

  await expect(button(page, "Review (1)")).toBeVisible();

  await restoreButton(page).click();

  await expect(button(page, "Review (2)")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toHaveCount(1);
  await expect(pending(page, "Not needed")).toBeVisible();
});

test("U restores the review sent from anywhere in the panel, as the strip of keys and the button's tip say, and does nothing once there's none to restore", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");
  await expect(hint(page, "U", "Restore review")).toHaveCount(0);
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(restoreButton(page)).toBeVisible();
  await button(page, "a.txt").focus();

  await expect(hint(page, "U", "Restore review")).toBeAttached();

  await restoreButton(page).hover();

  await expect(restoreButton(page).getByText("U", { exact: true })).toBeVisible();

  await page.keyboard.press("u");

  await expect(pending(page, "Why uppercase?")).toBeVisible();
  await expect(restoreButton(page)).toHaveCount(0);
  await expect(hint(page, "U", "Restore review")).toHaveCount(0);

  await page.keyboard.press("u");

  await expect(button(page, "Review (1)")).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toHaveCount(1);
});

test("a review sent can't be restored any more once one's been posted", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await agents.start("Reviewer");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(restoreButton(page)).toBeVisible();

  const opened = await openEmptyReview(page);

  await verdictOption(opened, "Approve").click();
  await postButton(opened, "Approve").click();
  await expect(confirmButton(opened, "Approve")).toBeEnabled();
  await expect(restoreButton(page)).toHaveCount(1);
  await confirmButton(opened, "Approve").click();

  await expect(opened).toHaveCount(0);
  expect(pull.posts).toHaveLength(1);
  await expect(restoreButton(page)).toHaveCount(0);
});
