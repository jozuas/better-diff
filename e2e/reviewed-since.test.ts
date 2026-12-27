import { runGit, writeFile } from "../test/repository";
import { showTab, sinceReviewRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { line, openFile } from "./panel";
import { reviewedBox, reviewedCheck } from "./reviewed";
import { answer, changedBars, sendReview, startWork } from "./since-review";

test("a file marked as reviewed since the last review shows only what's changed since it was marked, and the others what's changed since the review", async ({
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
  await expect(line(page, "ALPHA")).toBeVisible();
  await reviewedBox(page, "CHANGED a.txt").click();

  await expect(line(page, "ALPHA")).toHaveCount(0);
  await expect(changedBars(page)).toHaveCount(3);

  writeFile(repository, "a.txt", "KEPT\nALPHA\nBRAVO\nCharlie\n");

  await expect(line(page, "KEPT")).toBeVisible();
  await expect(reviewedBox(page, "CHANGED a.txt")).not.toBeChecked();
  await expect(line(page, "kept")).toBeVisible();
  // What changed before the file was marked, which shows only as it is.
  await expect(line(page, "ALPHA")).toBeVisible();
  await expect(line(page, "alpha")).toHaveCount(0);
  await expect(line(page, "CHARLIE")).toHaveCount(0);
  await expect(line(page, "newer")).toBeVisible();
  await expect(line(page, "later")).toBeVisible();

  writeFile(repository, "a.txt", "kept\nALPHA\nBRAVO\nCharlie\n");

  await expect(reviewedBox(page, "CHANGED a.txt")).toBeChecked();
});

test("sending a review marks no file as reviewed, and leaves those that are, and the changes since go from each file as it was sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "new.txt");
  await reviewedBox(page, "UNTRACKED new.txt").click();
  await expect(reviewedCheck(page, "UNTRACKED FILES (1)", "new.txt")).toBeVisible();
  await sendReview(page, agents);

  await expect(reviewedCheck(page, "UNTRACKED FILES (1)", "new.txt")).toBeVisible();
  await expect(reviewedCheck(page, "MODIFIED FILES (1)", "a.txt")).toHaveCount(0);

  writeFile(repository, "new.txt", "new\nnewer\n");
  runGit(repository, ["add", "new.txt"]);

  await expect(heading(page, "STAGED FILES (1), 0 of 1 reviewed")).toBeVisible();
  await expect(reviewedCheck(page, "STAGED FILES (1)", "new.txt")).toHaveCount(0);

  await showTab(page, "Commits");
  await sinceReviewRow(page).click();

  await expect(changedBars(page)).toHaveText([/new\.txt/u]);
  await expect(fileBar(page, "CHANGED new.txt")).toBeVisible();
  await expect(line(page, "newer")).toBeVisible();
});
