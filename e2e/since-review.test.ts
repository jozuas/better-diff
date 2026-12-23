import { readdirSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { deleteFile, runGit, writeFile } from "../test/repository";
import type { Agents } from "./agents";
import {
  branchOff,
  commitBar,
  commitFile,
  commitRow,
  comparisonBar,
  gitLines,
  picker,
  pickerRow,
  saying,
  shortOf,
  showTab,
  sinceReviewBar,
  sinceReviewRow,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { heading, hunkBar, status } from "./keyboard";
import { button, group, line, openFile } from "./panel";
import { comment, openReview, pending, review, sendTo } from "./review";

// Starts `fix-login` with a commit that changes `a.txt`, and leaves a change to its last line, and
// `new.txt`, uncommitted.
function startWork(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nbravo\ncharlie\n");
  branchOff(repository);
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\n", "Shout bravo");
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\nCHARLIE\n");
  writeFile(repository, "new.txt", "new\n");
}

// Sends the review of the worktree, with one comment, to an agent it starts.
async function sendReview(page: Page, agents: Agents, title = "Reviewer"): Promise<void> {
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "CHARLIE", "Why uppercase?");
  await agents.start(title);
  await sendTo(page, await openReview(page, 1), title);
  await expect(page.getByText(`Feedback sent to ${title}.`, { exact: true })).toBeVisible();
  await expect(review(page)).toBeHidden();
}

// Does what an agent does with a review: commits what was uncommitted with a change to it, then
// changes it again, and adds a file, uncommitted.
function answer(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\nCharlie\n");
  commitFile(repository, "new.txt", "new\nnewer\n", "Answer the review");
  writeFile(repository, "a.txt", "kept\nALPHA\nBRAVO\nCharlie\n");
  writeFile(repository, "later.txt", "later\n");
}

// The bars of the files whose diffs show, each by its status and its path.
function changedBars(page: Page) {
  return page.getByRole("group", { name: /^CHANGED /u });
}

test("once a review's sent, Commits has a row of the changes since, which says there are none until something changes, and then lists the files changed since, committed or not, and new ones, each diff going from the worktree as it was reviewed to the worktree as it is", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await showTab(page, "Commits");

  await expect(uncommittedRow(page)).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
  await expect(sinceReviewRow(page, true)).toHaveCount(0);

  await showTab(page, "Files");
  await sendReview(page, agents);
  await showTab(page, "Commits");

  await expect(sinceReviewRow(page, true)).toHaveText("No changes since last review");

  answer(repository);

  await expect(sinceReviewRow(page)).toHaveText(/^Changes since last review3 files$/u);

  await sinceReviewRow(page).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since the review sent .+ \u00B7 Just now$/u);
  await expect(changedBars(page)).toHaveText([/a\.txt/u, /later\.txt/u, /new\.txt/u]);
  await expect(line(page, "ALPHA")).toBeVisible();
  await expect(line(page, "CHARLIE")).toBeVisible();
  await expect(line(page, "Charlie")).toBeVisible();
  await expect(line(page, "newer")).toBeVisible();
  await expect(line(page, "later")).toBeVisible();
  // What was reviewed already: the line the branch changed, and the change then uncommitted.
  await expect(line(page, "bravo")).toHaveCount(0);
  await expect(line(page, "charlie")).toHaveCount(0);

  await showTab(page, "Files");

  await expect(group(page, "SINCE LAST REVIEW (3)")).toHaveText(["a.txt", "later.txt", "new.txt"]);
  expect(status(repository)).toBe(" M a.txt\n?? later.txt\n");
});

test("while the changes since the last review show, their diffs follow the worktree, and say there are none once it's as it was reviewed again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await expect(line(page, "later")).toBeVisible();

  writeFile(repository, "later.txt", "even later\n");

  await expect(line(page, "even later")).toBeVisible();

  deleteFile(repository, "later.txt");
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\nCHARLIE\n");
  writeFile(repository, "new.txt", "new\n");

  await expect(saying(page, "No changes since the last review")).toBeVisible();
  await expect(sinceReviewRow(page, true)).toBeVisible();
  expect(status(repository)).toBe(" M a.txt\n M new.txt\n");
});

// What the repository has of its own: its refs, its objects, its index and what git status says.
function own(repository: string): string[] {
  const objects = readdirSync(join(repository, ".git", "objects"), { recursive: true });

  return [
    ...gitLines(repository, ["for-each-ref"]),
    ...gitLines(repository, ["ls-files", "--stage"]),
    ...gitLines(repository, ["status", "--porcelain", "--untracked-files=all"]),
    ...objects.map(String).toSorted(),
  ];
}

test("keeping the worktree a review was sent of, and reading the changes since, leaves the repository's refs, objects and index as they were", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  const before = own(repository);

  await app.openPanel();
  await sendReview(page, agents);
  await showTab(page, "Commits");
  await expect(sinceReviewRow(page, true)).toBeVisible();

  expect(own(repository)).toStrictEqual(before);

  answer(repository);

  const after = own(repository);

  await sinceReviewRow(page).click();
  await expect(line(page, "later")).toBeVisible();

  expect(own(repository)).toStrictEqual(after);
  expect(readdirSync(join(repository, ".git", "better-diff")).toSorted()).toContain("reviewed");
});

test("↑ from COMMITS's heading selects the changes since the last review, and → moves focus into their diffs", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Shout bravo").click();
  await expect(commitBar(page, shortOf(repository, "HEAD^"))).toBeVisible();
  await heading(page, "COMMITS (2)").focus();
  await page.keyboard.press("ArrowUp");

  await expect(sinceReviewRow(page)).toBeFocused();
  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(commitBar(page, shortOf(repository, "HEAD^"))).toHaveCount(0);

  await page.keyboard.press("ArrowRight");

  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await sinceReviewRow(page).focus();
  await page.keyboard.press("ArrowUp");

  await expect(uncommittedRow(page)).toBeFocused();
  await expect(sinceReviewBar(page)).toHaveCount(0);
  expect(status(repository)).toBe(" M a.txt\n?? later.txt\n");
});

test("a line changed since the last review is commented on as the worktree's, committed or not, and the comment shows there and in the diff that changes the line", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await comment(page, "ALPHA", "Not this one");
  await comment(page, "newer", "And this?");

  await expect(pending(page, "Not this one")).toBeVisible();
  await expect(pending(page, "And this?")).toBeVisible();

  const opened = await openReview(page, 2);

  await expect(pending(opened, "Not this one")).toBeVisible();
  await expect(pending(opened, "And this?")).toBeVisible();

  await page.keyboard.press("Escape");
  await uncommittedRow(page).click();
  await showTab(page, "Files");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(pending(page, "Not this one")).toBeVisible();

  await sendTo(page, await openReview(page, 2), "Reviewer");
  await expect(review(page)).toBeHidden();
  await showTab(page, "Commits");

  // The review just sent is the last one, of the worktree as it is.
  await expect(sinceReviewRow(page, true)).toBeVisible();
});

test("the changes since the last review stay selected once Paseo reloads, and show on the host's other clients", async ({
  agents,
  app,
  otherDevice,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await otherDevice.app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await expect(line(page, "later")).toBeVisible();

  await page.reload();

  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(changedBars(page)).toHaveCount(3);

  await showTab(otherDevice.page, "Commits");

  await expect(sinceReviewRow(otherDevice.page)).toHaveText(/^Changes since last review3 files$/u);
});

test("with a head other than the worktree, Commits has no row of the changes since the last review, and COMMITS's heading is selected in its place", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);
  runGit(repository, ["branch", "feature"]);

  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await expect(sinceReviewBar(page)).toBeVisible();
  await button(page, "Head: fix-login").click();
  await pickerRow(page, "head", "feature").click();

  await expect(picker(page, "head")).toHaveCount(0);
  await expect(comparisonBar(page, "origin/main...feature")).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
  await expect(sinceReviewBar(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Commits shown", exact: true })).toBeVisible();
});
