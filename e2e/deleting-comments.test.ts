import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import {
  changeA,
  comment,
  confirmDelete,
  deleteButton,
  deleteComment,
  openReview,
  pending,
  review,
} from "./review";

test("deleting a comment under its line asks for confirmation, which Escape, or another button that asks, takes back", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const first = pending(page, "Why uppercase?");
  const second = pending(page, "Not needed");

  await deleteButton(first).click();

  await expect(confirmDelete(first)).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(deleteButton(first)).toBeVisible();

  await deleteButton(first).click();
  await deleteButton(second).click();

  await expect(confirmDelete(second)).toBeVisible();
  await expect(deleteButton(first)).toBeVisible();

  await confirmDelete(second).click();

  await expect(second).toBeHidden();
  await expect(first).toBeVisible();
  await expect(button(page, "Review (1)")).toBeVisible();
});

test("deleting a comment in the review asks for confirmation, which Escape takes back, leaving the review open", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 2);
  const first = pending(opened, "Why uppercase?");

  await deleteButton(first).click();

  await expect(confirmDelete(first)).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(deleteButton(first)).toBeVisible();
  await expect(review(page)).toBeVisible();

  await deleteButton(first).click();
  await opened.getByRole("button", { name: "Discard review", exact: true }).click();

  await expect(deleteButton(first)).toBeVisible();

  await deleteComment(pending(opened, "Not needed"));

  await expect(pending(opened, "Not needed")).toHaveCount(0);
  await expect(first).toBeVisible();
  await expect(opened.getByText("REVIEW · 1 PENDING", { exact: true })).toBeVisible();
});

test("closing the review takes back what one of its buttons asks", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await deleteButton(pending(opened, "Why uppercase?")).click();

  await expect(confirmDelete(opened)).toBeVisible();

  // Outside the review, which covers it from the bar at the panel's end.
  await page.mouse.click(5, 5);

  await expect(review(page)).toBeHidden();
  await expect(deleteButton(pending(await openReview(page, 1), "Why uppercase?"))).toBeVisible();
});
