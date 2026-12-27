import type { Locator, Page } from "@playwright/test";

import { runGit, worktreeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeTwoHunks, changeTwoTallHunks, hunkBar, staged } from "./keyboard";
import { box, findInput, line, openFile, selectLines, selectionBar } from "./panel";
import { changeA, comment, pending } from "./review";

// What the file at the path in the worktree says.
function inWorktree(repository: string, path: string): () => string {
  return () => String(worktreeFile(repository, path));
}

// Where the bar's bottom is on the page, each time it's called, which it's placed by once it knows
// how tall it is.
function barBottom(page: Page): () => Promise<number> {
  return async () => {
    const shown = await box(selectionBar(page));

    return shown.y + shown.height;
  };
}

// How far the bar's bottom is above the top of the line, each time it's called.
function aboveLine(page: Page, text: string): () => Promise<number> {
  const bottom = barBottom(page);

  return async () => {
    const shown = await box(line(page, text));

    return shown.y - (await bottom());
  };
}

function barButton(page: Page, name: string): Locator {
  return selectionBar(page).getByRole("button", { name, exact: true });
}

test("the bar over lines selected with the pointer has their actions, and the hunk's bar has none, and Stage Lines stages them", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "first");

  await expect(hunkBar(page, "a.txt").getByRole("button", { name: /Lines$/u })).toHaveCount(0);

  await barButton(page, "Stage Lines").click();

  await expect.poll(() => staged(repository)).toContain("+first\n");
  expect(staged(repository)).not.toContain("+last");
  await expect(selectionBar(page)).toBeHidden();
});

test("the bar over a line under one that has a comment is below it, clear of the comment", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "charlie");
  await expect.poll(aboveLine(page, "charlie")).toBeGreaterThan(0);

  await comment(page, "BRAVO", "Why uppercase?");
  await selectLines(page, "charlie");

  await expect.poll(aboveLine(page, "charlie")).toBeLessThan(0);
});

test("the bar over a line between comments, as once one's saved on it, is level with the line, clear of them both", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "bravo", "Was fine");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("m");
  await page.keyboard.type("Why uppercase?");
  await page.keyboard.press("Enter");

  const over = await box(pending(page, "Was fine"));
  const under = await box(pending(page, "Why uppercase?"));

  await expect(selectionBar(page)).toBeVisible();
  await expect.poll(barBottom(page)).toBeLessThan(under.y + 8);

  const shown = await box(selectionBar(page));

  expect(shown.y).toBeGreaterThan(over.y + over.height - 8);
  expect(shown.x + shown.width).toBeGreaterThan(under.x + under.width);
});

test("the bar over a selection let go of at the view's right edge is clear of the edge", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const text = await box(line(page, "first"));
  const { x, width } = await box(hunkBar(page, "a.txt"));
  const y = text.y + text.height / 2;

  await page.mouse.move(text.x + 1, y);
  await page.mouse.down();
  await page.mouse.move(x + width - 2, y, { steps: 5 });
  await page.mouse.up();

  await expect
    .poll(async () => {
      const shown = await box(selectionBar(page));

      return x + width - shown.x - shown.width;
    })
    .toBeCloseTo(8, 0);
});

test("the bar's Discard Lines discards the selected lines once pressed again", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "last");
  await barButton(page, "Discard Lines").click();

  await expect(barButton(page, "Confirm discard?")).toBeVisible();
  expect(inWorktree(repository, "a.txt")()).toContain("last\n");

  await barButton(page, "Confirm discard?").click();

  await expect.poll(inWorktree(repository, "a.txt")).not.toContain("last");
  expect(inWorktree(repository, "a.txt")()).toContain("first\n");
});

test("the bar over staged lines has Unstage Lines, which unstages them", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);
  runGit(repository, ["add", "a.txt"]);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await selectLines(page, "last");

  await expect(barButton(page, "Discard Lines")).toHaveCount(0);

  await barButton(page, "Unstage Lines").click();

  await expect.poll(() => staged(repository)).not.toContain("+last");
  expect(staged(repository)).toContain("+first\n");
});

test("lines the keyboard selects show the bar just above the start of the line the selection reaches, which moves along with it, and Backspace's question shows in it", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt", 2).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");

  const reached = await box(line(page, "last"));

  await expect.poll(barBottom(page)).toBeLessThan(reached.y + reached.height / 2);

  const shown = await box(selectionBar(page));

  expect(Math.abs(shown.x - reached.x)).toBeLessThan(20);

  await page.keyboard.press("ArrowUp");

  await expect.poll(barBottom(page)).toBeLessThan(shown.y + shown.height);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Backspace");

  await expect(barButton(page, "Confirm discard?")).toBeVisible();

  await page.keyboard.press("Backspace");

  await expect.poll(inWorktree(repository, "a.txt")).not.toContain("last");
  await expect(selectionBar(page)).toBeHidden();
});

test("the bar is back over the lines selected, where they're by then, once the find bar closes, but not once they're no longer selected", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "first 10", "first 12");

  const beside = aboveLine(page, "first 12");

  await expect.poll(beside).toBeGreaterThan(0);

  const shown = await beside();
  const from = await box(line(page, "first 12"));

  await page.keyboard.press("ControlOrMeta+f");

  await expect(findInput(page)).toBeFocused();
  await expect(selectionBar(page)).toBeHidden();

  await line(page, "first 12").hover();
  await page.mouse.wheel(0, 60);
  await expect
    .poll(async () => {
      const now = await box(line(page, "first 12"));

      return now.y;
    })
    .toBeLessThan(from.y - 40);
  await page.keyboard.press("Escape");

  await expect.poll(beside).toBeCloseTo(shown, 0);

  await barButton(page, "Stage Lines").click();

  await expect.poll(() => staged(repository)).toContain("+first 10\n+first 11\n+first 12\n");
  await expect(selectionBar(page)).toBeHidden();

  await page.keyboard.press("ControlOrMeta+f");
  await expect(findInput(page)).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(findInput(page)).toBeHidden();
  await expect(selectionBar(page)).toBeHidden();
});

test("a selection let go of past the hunk whose lines it selects shows the bar over that hunk's lines, with their actions", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "first", "last");

  await expect(selectionBar(page)).toHaveCount(1);

  const second = await box(hunkBar(page, "a.txt", 2));

  await expect.poll(barBottom(page)).toBeLessThanOrEqual(second.y);

  await barButton(page, "Stage Lines").click();

  await expect.poll(() => staged(repository)).toContain("+first\n");
  expect(staged(repository)).not.toContain("+last");
});

function linesMenu(page: Page): Locator {
  return page.getByRole("menu", { name: "a.txt", exact: true });
}

test("the menu of selected lines has their actions, then a line, then Comment and Copy, and its Stage Lines stages them", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "first");
  await line(page, "first").click({ button: "right" });

  await expect(linesMenu(page).getByRole("menuitem")).toHaveText([
    "Discard Lines",
    "Stage Lines",
    "Comment",
    "Copy",
  ]);
  await expect(linesMenu(page).getByRole("separator")).toHaveCount(1);

  await linesMenu(page).getByRole("menuitem", { name: "Stage Lines", exact: true }).click();

  await expect(linesMenu(page)).toBeHidden();
  await expect.poll(() => staged(repository)).toContain("+first\n");
  expect(staged(repository)).not.toContain("+last");
});

test("the menu's Discard Lines asks for confirmation in its place, with the menu open, and discards the selected lines once chosen again", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "last");
  await line(page, "last").click({ button: "right" });
  await linesMenu(page).getByRole("menuitem", { name: "Discard Lines", exact: true }).click();

  const confirm = linesMenu(page).getByRole("menuitem", { name: "Confirm discard?", exact: true });

  await expect(confirm).toBeVisible();
  await expect(barButton(page, "Confirm discard?")).toHaveCount(1);
  expect(inWorktree(repository, "a.txt")()).toContain("last\n");

  await confirm.click();

  await expect(linesMenu(page)).toBeHidden();
  await expect.poll(inWorktree(repository, "a.txt")).not.toContain("last");
  expect(inWorktree(repository, "a.txt")()).toContain("first\n");
});

test("with none of their hunk's lines selected, the menu of a diff's lines has only Comment and Copy", async ({
  app,
  page,
  repository,
}) => {
  changeTwoHunks(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await line(page, "first").click({ button: "right" });

  await expect(linesMenu(page).getByRole("menuitem")).toHaveText(["Comment", "Copy"]);
  await expect(linesMenu(page).getByRole("separator")).toHaveCount(0);
});
