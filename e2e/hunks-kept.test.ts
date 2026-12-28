import type { Page } from "@playwright/test";

import { runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { hunkBar, selectionOf, staged, stopTime } from "./keyboard";
import { changeLines, writeChanged } from "./numbered";
import { button, line, openFile, selectionBar, selectLines } from "./panel";

// The lines of `a.txt` the diff has changed, each as it's written there.
function changedIn(diff: string): string[] {
  return diff.split("\n").flatMap((text) => (text.startsWith("+a ") ? [text.slice(1)] : []));
}

function unstaged(repository: string): string {
  return runGit(repository, ["diff"]);
}

// Has the page's time, once stopped, go on little by little until the line shows, or no longer does, so
// that what's pressed next is pressed right after, and a question asked meanwhile is still waiting.
async function untilShown(page: Page, text: string, shows = true): Promise<void> {
  await expect
    .poll(async () => {
      await page.clock.runFor(20);

      return line(page, text).isVisible();
    })
    .toBe(shows);
}

// Expects Enter, pressed right after what has focus changed, to have done nothing: nothing's staged, and
// no action runs, as Backspace asks its question once what's there has shown for long enough.
async function expectNothingRan(page: Page, repository: string): Promise<void> {
  await page.clock.runFor(1000);
  await page.keyboard.press("Backspace");

  await expect(button(page, "Confirm discard?")).toBeVisible();
  expect(staged(repository)).toBe("");
}

test("focus stays on a hunk as an agent changes the file above it, and Enter then stages only that hunk", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [60, 100]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt", 2).focus();
  writeChanged(repository, [20, 40, 60, 100]);

  await expect(line(page, "a 40 changed")).toBeVisible();
  await expect(hunkBar(page, "a.txt", 4)).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(line(page, "a 100 changed")).toBeHidden();
  expect(changedIn(staged(repository))).toStrictEqual(["a 100 changed"]);
  expect(changedIn(unstaged(repository))).toStrictEqual([
    "a 20 changed",
    "a 40 changed",
    "a 60 changed",
  ]);
});

test("the lines selected stay selected as an agent changes the file above them, and as others there are staged elsewhere, and Enter then stages only them", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [60, 100, 101]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "a 101 changed");
  writeChanged(repository, [20, 60, 100, 101]);

  await expect(line(page, "a 20 changed")).toBeVisible();
  await expect.poll(selectionOf(page)).toStrictEqual(["a 101 changed"]);

  runGit(repository, ["add", "--patch", "a.txt"], "y\nq\n");

  await expect(line(page, "a 20 changed")).toBeHidden();
  await expect.poll(selectionOf(page)).toStrictEqual(["a 101 changed"]);
  await expect(selectionBar(page)).toBeVisible();
  await expect(hunkBar(page, "a.txt", 2)).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(selectionBar(page)).toBeHidden();
  expect(changedIn(staged(repository))).toStrictEqual(["a 20 changed", "a 101 changed"]);
});

test("in a group's view, the lines selected stay selected as the file above theirs is staged elsewhere, and Enter then stages only them", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "0.txt", "0\n");
  changeLines(repository, [100, 101]);
  writeFile(repository, "0.txt", "changed 0\n");

  await app.openPanel();
  await button(page, "MODIFIED FILES (2)").click();
  await selectLines(page, "a 101 changed");
  runGit(repository, ["add", "0.txt"]);

  await expect(line(page, "changed 0")).toBeHidden();
  await expect.poll(selectionOf(page)).toStrictEqual(["a 101 changed"]);
  await expect(selectionBar(page)).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(selectionBar(page)).toBeHidden();
  expect(changedIn(staged(repository))).toStrictEqual(["a 101 changed"]);
});

test("once an agent changes the hunk with focus, focus stays on its bar, with none of its lines selected, and Enter right then does nothing, as it was meant for the hunk as it was", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [60, 100]);

  await page.clock.install();
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await selectLines(page, "a 100 changed");
  await stopTime(page);
  writeChanged(repository, [60, 97, 100]);
  await untilShown(page, "a 97 changed");

  await expect(hunkBar(page, "a.txt", 2)).toBeFocused();
  expect(await selectionOf(page)()).toStrictEqual([]);

  await page.keyboard.press("Enter");

  await expectNothingRan(page, repository);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await untilShown(page, "a 97 changed", false);

  expect(changedIn(staged(repository))).toStrictEqual(["a 97 changed", "a 100 changed"]);
});

test("once an agent takes back the hunk with focus, focus moves to the hunk nearest to where it was, and Enter right then does nothing", async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [20, 60, 100]);

  await page.clock.install();
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt", 2).focus();
  await stopTime(page);
  writeChanged(repository, [20, 90]);
  await untilShown(page, "a 60 changed", false);

  await expect(hunkBar(page, "a.txt", 2)).toBeFocused();

  await page.keyboard.press("Enter");

  await expectNothingRan(page, repository);
});

test("in a group's view, once an agent takes back the changes of the file with focus, focus moves to the next file's first hunk, and Enter right then does nothing", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "b.txt", "b\n");
  changeLines(repository, [60]);
  writeFile(repository, "b.txt", "changed b\n");

  await page.clock.install();
  await app.openPanel();
  await button(page, "MODIFIED FILES (2)").click();
  await hunkBar(page, "a.txt").focus();
  await stopTime(page);
  writeChanged(repository, []);
  await untilShown(page, "a 60 changed", false);

  await expect(hunkBar(page, "b.txt")).toBeFocused();

  await page.keyboard.press("Enter");

  await expectNothingRan(page, repository);
});

test('"Confirm discard?" stays asked of a hunk an agent only moves, and is taken back once the hunk has other lines', async ({
  app,
  page,
  repository,
}) => {
  changeLines(repository, [60, 100]);

  await page.clock.install();
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt", 2).focus();
  await stopTime(page);
  await page.keyboard.press("Backspace");
  writeChanged(repository, [20, 60, 100]);
  await untilShown(page, "a 20 changed");

  await expect(button(page, "Confirm discard?")).toBeVisible();

  await page.keyboard.press("Backspace");
  await untilShown(page, "a 100 changed", false);

  expect(changedIn(unstaged(repository))).toStrictEqual(["a 20 changed", "a 60 changed"]);

  await page.keyboard.press("Backspace");

  await expect(button(page, "Confirm discard?")).toBeVisible();

  writeChanged(repository, [20, 57, 60]);
  await untilShown(page, "a 57 changed");

  await expect(button(page, "Confirm discard?")).toBeHidden();
});
