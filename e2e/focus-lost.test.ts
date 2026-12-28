import type { Locator, Page } from "@playwright/test";
import { z } from "zod";

import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitBar,
  commitFile,
  commitRow,
  comparisonBar,
  emptyCommits,
  pickerField,
  saying,
  shortOf,
  showTab,
  sidebarTab,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, headingOf, hunkBar } from "./keyboard";
import { hold } from "./messages";
import { button, openFile } from "./panel";
import { pluginId } from "./paseo";

// The branch's history and the state of the worktree and the index, which no key here changes.
function state(repository: string): string {
  return [
    runGit(repository, ["log", "--format=%H", "--all"]),
    runGit(repository, ["status", "--porcelain", "--untracked-files=all"]),
  ].join("");
}

// The heading of RECENT COMMITS, which focus moves to, rather than the toggle beside it, which has
// the same name, as the group has no count.
function recentHeading(page: Page): Locator {
  return heading(page, "RECENT COMMITS").filter({ has: page.getByRole("heading") });
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Blurrable {
  blur: () => void;
}

test("focus on the uncommitted changes' row, once R swaps what's compared and the row is gone, moves to what's selected in Commits, so keys still act", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\n");

  const before = state(repository);

  await app.openPanel();
  await showTab(page, "Commits");
  await uncommittedRow(page).focus();
  await page.keyboard.press("r");

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();
  await expect(uncommittedRow(page)).toHaveCount(0);
  await expect(recentHeading(page)).toBeFocused();

  await page.keyboard.press("r");

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  expect(state(repository)).toBe(before);
});

test("focus on Show more commits, once Enter lists the last of them and it's gone, moves to the last commit listed before them, so keys still act, and ↓ moves on to the first of them", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  emptyCommits(repository, "Step", 101);

  await app.openPanel();
  await showTab(page, "Commits");
  await button(page, "Show more commits").focus();
  await page.keyboard.press("Enter");

  await expect(button(page, "Show more commits")).toHaveCount(0);
  await expect(commitRow(page, "COMMITS (101)", "Step 2")).toBeFocused();

  await page.keyboard.press("ArrowDown");

  await expect(commitRow(page, "COMMITS (101)", "Step 1")).toBeFocused();
  await expect(commitBar(page, shortOf(repository, "HEAD~100"))).toBeVisible();
});

// A request for the files that differ between the commit's parent and the commit.
function filesOf(hash: string) {
  return z.object({
    message: z.object({
      type: z.literal("plugin.rpc.invoke.request"),
      pluginId: z.literal(pluginId),
      method: z.literal("commits.files"),
      input: z.object({ to: z.literal(hash) }),
    }),
  });
}

test("→ in a commit's row that isn't selected moves focus into its files' diff once it shows, though it's pressed before they're read", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const older = commitFile(repository, "a.txt", "changed a\n");

  commitFile(repository, "b.txt", "b\n");

  const files = await hold(page, filesOf(older));

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(hunkBar(page, "b.txt")).toBeVisible();

  await commitRow(page, "COMMITS (2)", "Change a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(files.held).toBe(1);
  files.release();

  await expect(hunkBar(page, "b.txt")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
});

test("→ in a commit's row leaves focus where it's moved on to before the commit's files' diff shows, as in the base's picker that B opened", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const older = commitFile(repository, "a.txt", "changed a\n");

  commitFile(repository, "b.txt", "b\n");

  const files = await hold(page, filesOf(older));

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(files.held).toBe(1);
  await page.keyboard.press("b");

  await expect(pickerField(page, "base")).toBeFocused();

  files.release();

  await expect(hunkBar(page, "a.txt")).toBeVisible();
  await expect(pickerField(page, "base")).toBeFocused();
});

test("→ in a commit's row that ↓ selected moves focus into its files' diff once it shows, rather than into the diff of what was selected before, which shows while they're read", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const older = commitFile(repository, "a.txt", "changed a\n");

  commitFile(repository, "b.txt", "b\n");

  const files = await hold(page, filesOf(older));

  await app.openPanel();
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(hunkBar(page, "b.txt")).toBeVisible();

  await commitRow(page, "COMMITS (2)", "Change b.txt").focus();
  await page.keyboard.press("ArrowDown");

  await expect(commitRow(page, "COMMITS (2)", "Change a.txt")).toBeFocused();
  await expect.poll(files.held).toBe(1);

  await page.keyboard.press("ArrowRight");
  files.release();

  await expect(hunkBar(page, "b.txt")).toHaveCount(0);
  await expect(hunkBar(page, "a.txt")).toBeFocused();
});

test("focus on a commit's row that → is to move into the diff of, once R swaps what's compared and the row is gone before the diff shows, moves to what's selected in Commits, so keys still act", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);

  const older = commitFile(repository, "a.txt", "changed a\n");

  commitFile(repository, "b.txt", "b\n");

  const before = state(repository);
  const files = await hold(page, filesOf(older));

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change a.txt").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(files.held).toBe(1);
  await page.keyboard.press("r");

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();
  await expect(commitRow(page, "COMMITS (2)", "Change a.txt")).toHaveCount(0);
  await expect(recentHeading(page)).toBeFocused();
  expect(state(repository)).toBe(before);
});

// Discards the file's hunk with its keys, from its bar.
async function discardByKey(page: Page, path: string): Promise<void> {
  await hunkBar(page, path).focus();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
}

test("once an action from the diff leaves the view nothing to show, focus moves to the open group's heading, or with nothing open, to the Files tab, so keys still act", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "committed a\n");
  writeFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await heading(page, "MODIFIED FILES (1)").click();
  await discardByKey(page, "a.txt");

  await expect(headingOf(page, "MODIFIED FILES")).toBeFocused();
  await expect(hunkBar(page, "a.txt")).toBeHidden();

  writeFile(repository, "a.txt", "changed again\n");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await discardByKey(page, "a.txt");

  await expect(saying(page, "No uncommitted changes")).toBeVisible();
  await expect(sidebarTab(page, "Files")).toBeFocused();
});

test("after a click on one of the sidebar's tabs, or on Swap, an arrow moves focus to what's selected in Commits", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await showTab(page, "Commits");
  await page.keyboard.press("ArrowDown");

  await expect(heading(page, "COMMITS (1)")).toBeFocused();

  await button(page, "Swap base and head").click();
  await page.keyboard.press("ArrowDown");

  await expect(comparisonBar(page, "fix-login...origin/main")).toBeVisible();
  await expect(recentHeading(page)).toBeFocused();
  await expect(sidebarTab(page, "Commits")).toHaveAttribute("aria-selected", "true");
});

test("focus that's left the panel stays where it is once what it was on in the panel is gone", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");

  await app.openPanel();
  await showTab(page, "Commits");

  const changed = commitRow(page, "COMMITS (1)", "Change a.txt");

  await changed.focus();
  await changed.evaluate((element: Blurrable) => {
    element.blur();
  });
  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Change a"]);

  await expect(commitRow(page, "COMMITS (1)", "Change a")).toBeVisible();
  await expect(changed).toHaveCount(0);
  await expect(page.locator("body")).toBeFocused();
});
