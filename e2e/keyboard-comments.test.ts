import { expect, test } from "./fixtures";
import { hint, hunkBar, selectionOf } from "./keyboard";
import { button, openFile } from "./panel";
import { answerWith, changeA, changeOnlyInIndex, editor, expectBetween, pending } from "./review";

test("M comments on the selected lines, and focus goes back to them, selected again, once the comment's saved or left", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");

  await expect(hint(page, "M", "Comment")).toBeVisible();

  await page.keyboard.press("m");

  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue("");
  await expect(page.getByText("Lines \u22123 to +3", { exact: true })).toBeVisible();

  await page.keyboard.type("Why uppercase?");
  await page.keyboard.press("Enter");

  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["bravo", "BRAVO"]);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("m");
  await page.keyboard.type("Never mind");
  await page.keyboard.press("Escape");
  await answerWith(page, "Escape");

  await expect(editor(page)).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect.poll(selectionOf(page)).toStrictEqual(["delta"]);
  await expect(pending(page, "Never mind")).toHaveCount(0);
});

test("M does nothing on a line that can't be commented on, as one only the index has", async ({
  app,
  page,
  repository,
}) => {
  changeOnlyInIndex(repository);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");

  await expect(hint(page, "M", "Comment")).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect.poll(selectionOf(page)).toStrictEqual(["TWO"]);
  await expect(hint(page, "M", "Comment")).toBeHidden();

  await page.keyboard.press("m");

  await expect(editor(page)).toHaveCount(0);
  await expect.poll(selectionOf(page)).toStrictEqual(["TWO"]);
});

test("Comment in the bar over selected lines teaches its key once the pointer rests on it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await button(page, "Comment").hover();

  await expect(page.getByRole("tooltip")).toHaveText("Comment M");
});
