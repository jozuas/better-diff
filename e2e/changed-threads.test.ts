import type { Locator, Page } from "@playwright/test";

import { runGit, writeFile } from "../test/repository";
import {
  commitBar,
  commitFile,
  commitRow,
  committedBars,
  shortOf,
  showTab,
  uncommittedRow,
} from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { heading } from "./keyboard";
import { line, openFile } from "./panel";
import { expectDown, showPull, threadOf, threadRow } from "./threads";

// The lines the thread says it was on.
function originalIn(thread: Locator): Locator {
  return thread.getByRole("group", { name: "Original lines", exact: true });
}

// Shows the uncommitted changes of `a.txt`.
async function openUncommitted(page: Page): Promise<void> {
  await showTab(page, "Commits");
  await uncommittedRow(page).click();
  await showTab(page, "Files");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
}

test("a thread stays beside the change that answers it, uncommitted, once it's committed, in the branch's diff and the commit's own, and once it's pushed, with the line it was on where the diff hasn't it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const thread = threadOf(page, "bob");
  const quiet = "kept\nalpha\nBravo, quietly\ncharlie\ndelta\n";

  writeFile(repository, "a.txt", quiet);
  await openDiscussed(page, app, pull);
  await openUncommitted(page);

  await expectDown(line(page, "BRAVO"), thread, line(page, "Bravo, quietly"));
  await expect(thread).toContainText("Changed, not committed");
  await expect(originalIn(thread)).toHaveCount(0);

  commitFile(repository, "a.txt", quiet, "Quieten bravo");
  await showTab(page, "Commits");
  await heading(page, "COMMITS (3)").click();

  await expectDown(line(page, "Bravo, quietly"), thread, line(page, "charlie"));
  await expect(thread).toContainText("Changed, not pushed");
  await expect(originalIn(thread)).toHaveText("BRAVO");

  await commitRow(page, "COMMITS (3)", "Quieten bravo").click();

  await expect(commitBar(page, shortOf(repository))).toBeVisible();
  await expectDown(line(page, "BRAVO"), thread, line(page, "Bravo, quietly"));
  await expect(originalIn(thread)).toHaveCount(0);

  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);
  await page.reload();
  await heading(page, "COMMITS (3)").click();

  await expectDown(line(page, "Bravo, quietly"), thread, line(page, "charlie"));
  await expect(thread).toContainText("Line changed");
  await expect(originalIn(thread)).toHaveText("BRAVO");
});

test("a thread on a line that's removed, with nothing in its place, shows under the line before it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const thread = threadOf(page, "bob");

  commitFile(repository, "a.txt", "kept\nalpha\ncharlie\ndelta\n", "Leave bravo out");
  await openDiscussed(page, app, pull);

  await expectDown(line(page, "alpha"), thread, line(page, "charlie"));
  await expect(thread).toContainText("Removed, not pushed");
  await expect(originalIn(thread)).toHaveText("BRAVO");

  await showPull(page);

  await expect(threadRow(page, "bob")).toContainText("Removed, not pushed");
  await expect(threadRow(page, "bob")).toHaveAccessibleName(/, Removed, not pushed$/u);
});

test("T, and pressing a thread in the Pull request tab, stay in what's selected in Commits where it shows the thread, and else select what does", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const thread = threadOf(page, "bob");

  commitFile(repository, "b.txt", "one\n", "Add b");
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\necho\n");
  await openDiscussed(page, app, pull);
  await heading(page, "COMMITS (3)").click();
  await expect(committedBars(page)).toHaveText([/a\.txt/u, /b\.txt/u]);
  await page.keyboard.press("t");

  await expect(thread).toBeFocused();
  await expect(committedBars(page)).toHaveText([/a\.txt/u, /b\.txt/u]);

  await showPull(page);
  await threadRow(page, "bob").click();

  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
  await expect(thread).toBeInViewport();

  await page.keyboard.press("ArrowRight");

  await expect(thread).toBeFocused();

  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();
  await expect(commitBar(page, shortOf(repository, "HEAD~2"))).toBeVisible();
  await page.keyboard.press("t");

  await expect(thread).toBeFocused();
  await expect(commitBar(page, shortOf(repository, "HEAD~2"))).toBeVisible();

  await commitRow(page, "COMMITS (3)", "Add b").click();
  await expect(commitBar(page, shortOf(repository))).toBeVisible();
  await page.keyboard.press("t");

  await expect(thread).toBeFocused();
  await expect(line(page, "echo")).toBeVisible();
});
