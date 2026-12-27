import { expect, test } from "./fixtures";
import { hint, hunkBar, strip } from "./keyboard";
import { button, line, openFile } from "./panel";
import {
  answerWith,
  changeA,
  changeAAndB,
  comment,
  confirmDelete,
  editor,
  messageBox,
  pending,
  review,
  saveWithEnter,
} from "./review";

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

test("in the review, the arrow down from the end of the message moves focus into the comments it lists, down through them and up back to the message, and the arrow right shows one in its diff, with focus on it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "b.txt");
  await comment(page, "TWO", "Why two?");
  await openFile(page, "MODIFIED FILES (2)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.type("Fix");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowDown");

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(pending(opened, "Why uppercase?")).toBeFocused();
  await expect(strip(page)).toHaveText(
    /^(?:↩|Enter) Edit(?:⌫|Backspace) Delete(?:(?:⌘↩|Ctrl\+Enter) Send to agent…)?↓ ↑ Move→ Diff(?:⇧⌫|Shift\+Backspace) Discard reviewEsc Close$/u,
  );

  await page.keyboard.press("ArrowDown");

  await expect(pending(opened, "Why two?")).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");

  await expect(opened).toHaveCount(0);
  await expect(line(page, "TWO")).toBeVisible();
  await expect(pending(page, "Why two?")).toBeFocused();
});

test("in the review's list, Enter edits a comment there, with focus back on it once saved or left, and Backspace deletes it once confirmed, with focus on the one that takes its place", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");
  await comment(page, "BRAVO", "Why uppercase?");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(editor(opened)).toBeFocused();

  await editor(opened).fill("Why so loud?");
  await saveWithEnter(page);

  await expect(pending(opened, "Why so loud?")).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");

  await expect(pending(opened, "Why so loud?")).toBeFocused();

  await page.keyboard.press("Backspace");

  await expect(confirmDelete(pending(opened, "Why so loud?"))).toBeVisible();

  await answerWith(page, "Backspace");

  await expect(pending(opened, "Why so loud?")).toHaveCount(0);
  await expect(pending(opened, "Not needed")).toBeFocused();

  await page.reload();

  await expect(button(page, "Review (1)")).toBeVisible();
});

test("shift+Backspace in the review's list discards the review once confirmed, which Escape takes back, and focus goes back to the panel", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("a");

  const opened = review(page);

  await expect(messageBox(opened)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+Backspace");

  await expect(button(page, "Confirm discard?")).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(button(page, "Discard review")).toBeVisible();
  await expect(pending(opened, "Why uppercase?")).toBeFocused();

  await page.keyboard.press("Shift+Backspace");
  await answerWith(page, "Shift+Backspace");

  await expect(opened).toHaveCount(0);
  await expect(pending(page, "Why uppercase?")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.reload();

  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(button(page, "Review (1)")).toHaveCount(0);
});
