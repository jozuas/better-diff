import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { deleteFile, runGit, writeFile } from "../test/repository";
import { saying, showTab, sinceReviewRow, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { status } from "./keyboard";
import { button, openFile } from "./panel";
import { agentItem, comment, openReview, pending, restoreButton, review, sendTo } from "./review";
import { answer, changedBars, sendReview, startWork } from "./since-review";

const changedSince = /^Changes since last review4 files$/u;

async function expectNoRow(page: Page): Promise<void> {
  await expect(uncommittedRow(page)).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
  await expect(sinceReviewRow(page, true)).toHaveCount(0);
}

test("a review nothing could be sent of, or that's restored, discarded, or refused by the agent, leaves the changes since the last one as they were, and the next one sent starts them from none again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);
  writeFile(repository, "gone.txt", "gone\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (2)", "gone.txt");
  await comment(page, "gone", "Is it needed?");
  await agents.start("Reviewer");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  deleteFile(repository, "gone.txt");
  answer(repository);
  await showTab(page, "Commits");
  await expect(sinceReviewRow(page)).toHaveText(changedSince);

  await restoreButton(page).click();
  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect(page.getByText(/^Nothing was sent\. 1 comment wasn't/u)).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveText(changedSince);

  await review(page).getByRole("button", { name: "Discard review", exact: true }).click();
  await review(page).getByRole("button", { name: "Confirm discard?", exact: true }).click();

  await expect(button(page, "Review (1)")).toHaveCount(0);
  await expect(sinceReviewRow(page)).toHaveText(changedSince);

  await sinceReviewRow(page).click();
  await comment(page, "ALPHA", "Not this one");
  await agents.startRefusing("Refusing");
  await sendTo(page, await openReview(page, 1), "Refusing");

  await expect(page.getByText("Couldn't send feedback: Refused.", { exact: true })).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveText(changedSince);

  await page.keyboard.press("Escape");
  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect(saying(page, "No changes since the last review")).toBeVisible();
  await expect(sinceReviewRow(page, true)).toBeVisible();
  // Those of the two sent, and of none that weren't.
  expect(readdirSync(join(repository, ".git", "better-diff", "reviewed"))).toHaveLength(2);
});

test("a comment sent by itself leaves the changes since the last review as they were, still showing, and the rest, sent as the review, starts them from none again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const changed = /^Changes since last review3 files$/u;

  startWork(repository);
  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await comment(page, "ALPHA", "Why this too?");
  await comment(page, "Charlie", "Better");
  await pending(page, "Why this too?").focus();
  await page.keyboard.press("g");
  await agentItem(page, "Reviewer").click();

  await expect(page.getByText("Comment sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(pending(page, "Why this too?")).toHaveCount(0);
  await expect(sinceReviewRow(page)).toHaveText(changed);
  await expect(changedBars(page)).toHaveCount(3);
  await expect(pending(page, "Better")).toBeVisible();

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect(saying(page, "No changes since the last review")).toBeVisible();
  await expect(sinceReviewRow(page, true)).toBeVisible();
});

test("where the worktree reviewed can't be kept, the review's sent all the same, and Commits has no row of the changes since until the next one, nor once the worktree reviewed is no longer kept", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const kept = join(".git", "better-diff");

  startWork(repository);
  // A file where Better Diff keeps worktrees, so that it can't make a directory there.
  writeFile(repository, kept, "");

  await app.openPanel();
  await sendReview(page, agents);
  await showTab(page, "Commits");

  await expectNoRow(page);

  deleteFile(repository, kept);
  await showTab(page, "Files");
  await sendReview(page, agents, "Second");
  await showTab(page, "Commits");

  await expect(sinceReviewRow(page, true)).toBeVisible();

  rmSync(join(repository, kept), { recursive: true });
  answer(repository);

  await expectNoRow(page);
  expect(status(repository)).toBe(" M a.txt\n?? later.txt\n");
});

test("what changed since the review in a file whose contents then git has pruned from the repository can't be read, and the view says why", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);
  writeFile(repository, "b.txt", "reviewed\n");
  runGit(repository, ["add", "b.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add b", "b.txt"]);

  await app.openPanel();
  await sendReview(page, agents);
  writeFile(repository, "b.txt", "amended\n");
  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Add b", "b.txt"]);
  runGit(repository, ["reflog", "expire", "--expire=now", "--expire-unreachable=now", "--all"]);
  runGit(repository, ["gc", "--quiet", "--prune=now"]);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();

  await expect(page.getByText(/unable to read/u)).toBeVisible();
});
