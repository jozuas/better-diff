import { writeFile } from "../test/repository";
import { commitFile, showTab, sinceReviewRow, uncommittedRow } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { button, line, openFile } from "./panel";
import {
  comment,
  expectBetween,
  expectUnder,
  openReview,
  pending,
  prompt,
  review,
  sendTo,
} from "./review";
import { sendReview, startWork } from "./since-review";

test("a line removed since the last review is commented on as HEAD's, where HEAD still has it, or else as one of where the branch left its base, and shows under it in each diff that has it so, while one neither has takes no comment", async ({
  agents,
  app,
  page,
  repository,
}) => {
  startWork(repository);

  await app.openPanel();
  await sendReview(page, agents);
  commitFile(repository, "a.txt", "alpha\nBRAVO\nCharlie\n", "Answer the review");
  writeFile(repository, "a.txt", "ALPHA\nBRAVO\nCharlie\n");
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();

  await expect(fileBar(page, "CHANGED a.txt")).toBeVisible();

  await comment(page, "alpha", "Why shout?");
  await comment(page, "kept", "Why remove this?");
  await expectBetween(page, "Why remove this?", "kept", "alpha");
  await expectUnder(page, "Why shout?", "alpha");

  await line(page, "CHARLIE").hover();

  await expect(button(page, "Add review comment")).toHaveCount(0);

  await uncommittedRow(page).click();
  await showTab(page, "Files");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expectUnder(page, "Why shout?", "alpha");
  await expect(pending(page, "Why remove this?")).toHaveCount(0);

  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();

  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();
  await expectBetween(page, "Why remove this?", "kept", "alpha");

  const opened = await openReview(page, 2);

  await expect(pending(opened, "Why shout?")).toContainText(
    /^On removed line 1 of a\.txt: “.+”−1\s*alpha/u,
  );
  await expect(pending(opened, "Why remove this?")).toContainText(
    /^On removed line 1 of a\.txt: “.+”−1\s*kept\s*on origin\/main/u,
  );

  const reviewer = await agents.start("Another");

  await sendTo(page, opened, "Another");

  await expect(review(page)).toBeHidden();
  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "uncommitted",
        comments: [{ filePath: "a.txt", side: "old", lineNumber: 1, body: "Why shout?" }],
      },
      {
        mode: "base",
        baseRef: "origin/main",
        comments: [{ filePath: "a.txt", side: "old", lineNumber: 1, body: "Why remove this?" }],
      },
    ],
  ]);
});
