import type { Locator, Page } from "@playwright/test";

import { commitAll, runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeTwoTallHunks, hunkBar } from "./keyboard";
import { box, button, line, openFile, selectionBar } from "./panel";
import { changeA, editor, pending } from "./review";

// The middle of the line's number, on the left of its text.
async function numberOf(shown: Locator): Promise<{ x: number; y: number }> {
  const text = await box(shown);

  return { x: text.x - 20, y: text.y + text.height / 2 };
}

async function moveToNumber(page: Page, shown: Locator): Promise<void> {
  const { x, y } = await numberOf(shown);

  await page.mouse.move(x, y, { steps: 5 });
}

// Drags from the first line's number to the last's.
async function dragNumbers(page: Page, first: Locator, last: Locator): Promise<void> {
  await moveToNumber(page, first);
  await page.mouse.down();
  await moveToNumber(page, last);
  await page.mouse.up();
}

// Drags from the comment button of the first line to beside the last.
async function dragCommentButton(page: Page, first: Locator, last: Locator): Promise<void> {
  await first.hover();

  const from = await box(button(page, "Add review comment"));
  const to = await numberOf(last);

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y, { steps: 5 });
}

function staged(repository: string): string {
  return runGit(repository, ["diff", "--cached", "-U0"]);
}

test("dragging over lines' numbers selects them, up or down, and shows the bar over them, whose key stages them", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "kept\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "kept\none\ntwo\nthree\nfour\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await dragNumbers(page, line(page, "three"), line(page, "two"));

  await expect(button(page, "Stage Lines")).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("Enter");

  await expect.poll(() => staged(repository)).toContain("+two\n+three\n");
  expect(staged(repository)).not.toMatch(/\+(?:one|four)/u);
});

test("a click on a line's number selects the line", async ({ app, page, repository }) => {
  writeFile(repository, "a.txt", "kept\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "kept\none\ntwo\nthree\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await dragNumbers(page, line(page, "two"), line(page, "two"));
  await button(page, "Stage Lines").click();

  await expect.poll(() => staged(repository)).toContain("+two\n");
  expect(staged(repository)).not.toMatch(/\+(?:one|three)/u);
});

test("dragging from a line's comment button starts a comment on the lines it's dragged over, once it's let go", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await dragCommentButton(page, line(page, "alpha"), line(page, "charlie"));

  await expect(editor(page)).toHaveCount(0);

  await page.mouse.up();

  await expect(editor(page)).toBeFocused();
  await expect(page.getByText("Lines 2\u20134", { exact: true })).toBeVisible();
  await expect(selectionBar(page)).toHaveCount(0);

  await page.keyboard.type("All of these");
  await page.keyboard.press("Enter");

  await expect(pending(page, "All of these")).toContainText("Lines 2\u20134");
});

test("dragging from a line's comment button back to the line comments on it alone", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await dragCommentButton(page, line(page, "alpha"), line(page, "charlie"));
  await moveToNumber(page, line(page, "alpha"));
  await page.mouse.up();

  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("Only this");
  await page.keyboard.press("Enter");

  await expect(pending(page, "Only this")).toBeVisible();
  await expect(pending(page, "Only this")).not.toContainText("Lines");
});

test("dragging over numbers past the bottom of the view scrolls to the lines it reaches", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(line(page, "first 40")).not.toBeInViewport();

  const from = await numberOf(line(page, "first 5"));

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await expect(async () => {
    await page.mouse.move(from.x, 700);
    await page.mouse.move(from.x, 719);
    await expect(line(page, "first 40")).toBeInViewport({ timeout: 100 });
  }).toPass();
  await moveToNumber(page, line(page, "first 40"));
  await page.mouse.up();
  await button(page, "Stage Lines").click();

  await expect.poll(() => staged(repository)).toContain("+first 5\n");
  expect(staged(repository)).toContain("+first 40\n");
  expect(staged(repository)).not.toContain("+first 4\n");
});

test.describe("in a window wide enough for side by side", () => {
  test.use({ viewport: { width: 2048, height: 720 } });

  test("dragging over the numbers of either side selects its lines alone", async ({
    app,
    page,
    repository,
  }) => {
    writeFile(repository, "a.txt", "kept\nold one\nold two\nlast\n");
    commitAll(repository);
    writeFile(repository, "a.txt", "kept\nnew one\nnew two\nlast\n");

    await app.openPanel();
    await openFile(page, "MODIFIED FILES (1)", "a.txt");
    await dragNumbers(page, line(page, "old one"), line(page, "old two"));
    await button(page, "Stage Lines").click();

    await expect.poll(() => staged(repository)).toContain("-old one\n-old two\n");
    expect(staged(repository)).not.toContain("+new");
  });

  test("dragging from a comment button on the old side comments on its lines", async ({
    app,
    page,
    repository,
  }) => {
    writeFile(repository, "a.txt", "kept\nold one\nold two\nlast\n");
    commitAll(repository);
    writeFile(repository, "a.txt", "kept\nnew one\nnew two\nlast\n");

    await app.openPanel();
    await openFile(page, "MODIFIED FILES (1)", "a.txt");
    await dragCommentButton(page, line(page, "old one"), line(page, "old two"));
    await page.mouse.up();
    await editor(page).fill("Both gone");
    await page.keyboard.press("Enter");

    await expect(pending(page, "Both gone")).toContainText("Lines 2\u20133");

    const shown = await box(pending(page, "Both gone"));
    const newSide = await box(line(page, "new two"));

    expect(shown.x + shown.width).toBeLessThan(newSide.x);
  });
});
