import { expect, test } from "./fixtures";
import { fileBar, headingOf } from "./keyboard";
import { button, line } from "./panel";
import { changeAAndB, comment, pending } from "./review";
import { reviewedBox } from "./reviewed";
import { answerGitHub, onSide, threadBy, threadOf } from "./threads";

test("N and T, going to a comment or a thread in a file marked as reviewed in a view of several, show its diff there, with the others, until that's hidden again", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 2, "b.txt") }]);
  await app.openPanel();
  await headingOf(page, "MODIFIED FILES").click();
  await comment(page, "BRAVO", "Why uppercase?");
  await reviewedBox(page, "MODIFIED a.txt").click();
  await reviewedBox(page, "MODIFIED b.txt").click();
  await expect(line(page, "BRAVO")).toHaveCount(0);
  await expect(line(page, "TWO")).toHaveCount(0);
  await page.keyboard.press("n");

  await expect(pending(page, "Why uppercase?")).toBeFocused();
  await expect(reviewedBox(page, "MODIFIED a.txt")).toBeChecked();
  await expect(fileBar(page, "MODIFIED b.txt")).toBeVisible();
  await expect(line(page, "TWO")).toHaveCount(0);

  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(fileBar(page, "MODIFIED a.txt")).toBeAttached();
  await expect(line(page, "BRAVO")).toHaveCount(1);

  await fileBar(page, "MODIFIED b.txt").getByRole("button", { name: "Hide diff" }).click();

  await expect(line(page, "TWO")).toHaveCount(0);
  await expect(button(page, "Show diff")).toHaveCount(1);
});
