import { runGit, writeFile } from "../test/repository";
import {
  branchOff,
  commitOnBase,
  gitLines,
  saying,
  showTab,
  sidebarTab,
  sinceReviewBar,
  sinceReviewRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { status } from "./keyboard";
import { countOn, writeChanged } from "./numbered";
import { box, button, group, line, openFile, scrollToTop } from "./panel";
import { comment, openReview, sendTo } from "./review";
import { reviewedBox } from "./reviewed";
import { answer, changedBars, sendReview, startWork } from "./since-review";

const addComment = "Add review comment";

// A window wide enough for the diffs, in the Auto style, to show side by side.
const wide = { width: 2048, height: 720 };

test("the changes since the last review are those to the worktree reviewed, whatever's been amended or rebased since, with a file renamed listed once, by its new path", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);
  writeFile(repository, "old.txt", "one\ntwo\nthree\nfour\nfive\n");
  runGit(repository, ["add", "old.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add old", "old.txt"]);

  await app.openPanel();
  await sendReview(page, agents);

  runGit(repository, ["add", "--all"]);
  runGit(repository, ["commit", "--quiet", "--amend", "--no-edit"]);
  commitOnBase(repository, "fix-login", "base.txt", "landed\n");
  runGit(repository, ["rebase", "--quiet", "origin/main"]);
  runGit(repository, ["mv", "old.txt", "moved.txt"]);
  writeFile(repository, "moved.txt", "one\ntwo\nthree\nfour\nFIVE\n");
  runGit(repository, ["commit", "--quiet", "--all", "--amend", "--no-edit"]);

  await showTab(page, "Commits");
  await sinceReviewRow(page).click();

  await expect(line(page, "FIVE")).toBeVisible();
  await expect(line(page, "five")).toBeVisible();
  await expect(line(page, "landed")).toBeVisible();
  await expect(changedBars(page)).toHaveCount(2);
  await expect(line(page, "CHARLIE")).toHaveCount(0);

  await showTab(page, "Files");

  await expect(group(page, "SINCE LAST REVIEW (2)")).toHaveText([/base\.txt/u, /moved\.txt/u]);
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..HEAD"])).toStrictEqual([
    "Add old",
    "Shout bravo",
  ]);
});

test("while the changes since the last review are selected, no line that only the worktree reviewed had takes a comment, inline or side by side, Commits has its dot, and a file marked as reviewed by mistake shows what it did once it's unmarked", async ({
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
  await line(page, "ALPHA").hover();

  await expect(button(page, addComment)).toBeVisible();

  await line(page, "CHARLIE").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await showTab(page, "Files");

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits, uncommitted changes");

  await reviewedBox(page, "CHANGED a.txt").click();

  await expect(line(page, "ALPHA")).toHaveCount(0);

  await reviewedBox(page, "CHANGED a.txt").click();

  await expect(line(page, "ALPHA")).toBeVisible();
  await expect(line(page, "alpha")).toBeVisible();

  // Were it still taken as marked, only this would show as changed since.
  writeFile(repository, "a.txt", "KEPT\nALPHA\nBRAVO\nCharlie\n");

  await expect(line(page, "KEPT")).toBeVisible();
  await expect(line(page, "alpha")).toBeVisible();
  await expect(line(page, "CHARLIE")).toBeVisible();

  await page.setViewportSize(wide);

  await expect(line(page, "BRAVO")).toHaveCount(2);

  await line(page, "CHARLIE").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await line(page, "BRAVO").last().hover();

  await expect(button(page, addComment)).toBeVisible();

  runGit(repository, ["add", "--all"]);
  runGit(repository, ["commit", "--quiet", "--message", "Commit"]);

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits");
  await expect(sinceReviewBar(page)).toBeVisible();
  expect(status(repository)).toBe("");
});

test("as the worktree changes, the line at the top of the changes since the last review stays in place, and the lines shown around their hunks still show", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const last = Array.from({ length: 60 }, (_, index) => index + 130);

  writeChanged(repository, []);
  branchOff(repository);
  writeChanged(repository, [5]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "a 5 changed", "Why?");
  await agents.start("Reviewer");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(button(page, "Restore sent review")).toBeVisible();

  writeChanged(repository, [5, 80, ...last]);

  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await expect(line(page, "a 80 changed")).toBeVisible();
  await countOn(page, 2, 43).click();
  await expect(line(page, "a 100")).toHaveCount(1);
  await scrollToTop(page, "a 160 changed");

  const { y } = await box(line(page, "a 160 changed"));

  writeChanged(repository, [5, 20, 21, 80, ...last]);

  await expect(line(page, "a 20 changed")).toHaveCount(1);
  await expect(line(page, "a 100")).toHaveCount(1);

  const after = await box(line(page, "a 160 changed"));

  expect(after.y).toBe(y);
  await expect(saying(page, "No changes since the last review")).toHaveCount(0);
});
