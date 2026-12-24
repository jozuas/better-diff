import { expect, test } from "./fixtures";
import { hint, hunkBar } from "./keyboard";
import { openFile } from "./panel";
import { changeA, comment, review } from "./review";

test("A opens the review while comments are pending, and once Escape closes it, focus is back where it was", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("a");

  await expect(hint(page, "/", "Filter")).toBeVisible();
  await expect(hint(page, "A", "Review")).toHaveCount(0);

  await comment(page, "BRAVO", "Why uppercase?");
  await hunkBar(page, "a.txt").focus();

  await expect(hint(page, "A", "Review")).toBeVisible();

  await page.keyboard.press("a");

  await expect(review(page)).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(review(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
});
