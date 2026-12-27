import { z } from "zod";

import { runGit, writeFile } from "../test/repository";
import { reviewKey } from "../test/review-writes";
import {
  commitFile,
  commitOnBase,
  committedBars,
  showTab,
  sinceReviewBar,
  sinceReviewRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { answer, changedBars, sendReview, startWork } from "./since-review";
import { metadataSetter } from "./workspace-metadata";

test("what was last sent is kept by the branch it was sent from: with another checked out, Commits has no row of the changes since, and COMMITS's heading is selected in its place, and it's there again once the first is", async ({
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
  await expect(changedBars(page)).toHaveCount(3);

  runGit(repository, ["add", "--all"]);
  runGit(repository, ["commit", "--quiet", "--message", "Answer it all"]);
  runGit(repository, ["checkout", "--quiet", "-b", "typo", "main"]);
  commitFile(repository, "typo.txt", "fixed\n", "Fix a typo");

  await expect(committedBars(page)).toHaveText([/typo\.txt/u]);
  await expect(sinceReviewBar(page)).toHaveCount(0);
  await expect(sinceReviewRow(page)).toHaveCount(0);
  await expect(sinceReviewRow(page, true)).toHaveCount(0);

  runGit(repository, ["checkout", "--quiet", "fix-login"]);

  await expect(sinceReviewRow(page)).toHaveText(/^Changes since last review3 files$/u);

  await sinceReviewRow(page).click();

  await expect(changedBars(page)).toHaveCount(3);
});

test("the changes since the last review stay selected while the branch is being rebased", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);
  await app.openPanel();
  await sendReview(page, agents);
  answer(repository);
  runGit(repository, ["add", "--all"]);
  runGit(repository, ["commit", "--quiet", "--message", "Answer it all"]);
  commitOnBase(repository, "fix-login", "later.txt", "landed\n");
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();
  await expect(changedBars(page)).toHaveCount(3);

  // Stops at what both have added.
  expect(() => runGit(repository, ["rebase", "origin/main"])).toThrow("git rebase --continue");
  await expect(button(page, "Head: fix-login")).toHaveCount(0);

  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(sinceReviewRow(page)).toBeVisible();

  runGit(repository, ["rebase", "--abort"]);

  await expect(button(page, "Head: fix-login")).toBeVisible();
  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(changedBars(page)).toHaveCount(3);
});

const branch = "refs/heads/fix-login";

const kept = z.object({
  [reviewKey]: z.object({
    review: z.object({
      comments: z.json(),
      message: z.string(),
      marks: z.json(),
      reviewedOn: z.object({ [branch]: z.json() }),
    }),
    taken: z.json(),
  }),
});

test("what version 2 kept as reviewed, without a branch, counts for the one checked out as it's first read, and for no other from then on", async ({
  agents,
  app,
  page,
  repository,
  workspace,
}) => {
  startWork(repository);

  const setMetadata = await metadataSetter(page, workspace);

  await app.openPanel();
  await sendReview(page, agents);
  writeFile(repository, "later.txt", "later\n");

  const { review, taken } = kept.parse(await setMetadata({}))[reviewKey];
  const { reviewedOn, ...rest } = review;
  const reviewed = reviewedOn[branch];

  await setMetadata({ [reviewKey]: { review: { ...rest, reviewed }, taken } });
  await showTab(page, "Commits");
  await expect(sinceReviewRow(page)).toHaveText("Changes since last review1 file");
  await expect(async () => {
    expect(await setMetadata({})).toMatchObject({
      [reviewKey]: { review: { reviewedOn: { [branch]: reviewed } } },
    });
  }).toPass();

  runGit(repository, ["stash", "--quiet", "--include-untracked"]);
  runGit(repository, ["checkout", "--quiet", "main"]);

  await expect(button(page, "Head: main")).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
});
