import { commit } from "../test/commits";
import { runGit } from "../test/repository";
import {
  commitBar,
  commitFile,
  commitOnBase,
  commitRow,
  commitTwice,
  shortOf,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, status } from "./keyboard";
import { button, line } from "./panel";
import { comment, expectBetween, expectUnder, openReview, pending, prompt, sendTo } from "./review";

// The button that starts a comment on the line the pointer is over.
const addComment = "Add review comment";

test("a line of a selected commit that HEAD still has is commented on as HEAD's, whether or not HEAD is at the commit, and shows the comments on it, and none that a later commit changed is, nor of what's new on the base", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "a.txt", "first\nkept\nalpha\nBRAVO!\ncharlie\ndelta\n", "Shout louder");
  commitOnBase(repository, "fix-login", "base.txt", "landed\n");

  await app.openPanel();
  await comment(page, "BRAVO!", "Why louder?");
  await comment(page, "charlie", "Keep this");
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();

  // The branch's diff, which has its line, stays shown until the commit's is read.
  await expect(line(page, "BRAVO!")).toHaveCount(0);
  await expect(line(page, "bravo")).toBeVisible();
  await expectUnder(page, "Keep this", "charlie");
  await expect(pending(page, "Why louder?")).toHaveCount(0);

  await line(page, "BRAVO").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await comment(page, "alpha", "And this");
  await expectBetween(page, "And this", "alpha", "bravo");

  await heading(page, "NEW ON BASE (1)").click();

  await expect(fileBar(page, "COMMITTED base.txt")).toBeVisible();

  await line(page, "landed").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await heading(page, "COMMITS (3)").click();

  await expect(line(page, "first")).toBeVisible();
  await expectUnder(page, "And this", "alpha");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 3), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "uncommitted",
        comments: [
          { filePath: "a.txt", side: "new", lineNumber: 3, body: "And this" },
          { filePath: "a.txt", side: "new", lineNumber: 5, body: "Keep this" },
        ],
      },
      {
        mode: "base",
        comments: [{ filePath: "a.txt", side: "new", lineNumber: 4, body: "Why louder?" }],
      },
    ],
  ]);
  expect(status(repository)).toBe("");
});

test("a line of a selected commit is commented on in the file HEAD has it in, though a later commit renamed that", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["mv", "a.txt", "b.txt"]);
  commit(repository, "Rename a");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout bravo").click();

  await expect(commitBar(page, shortOf(repository, "HEAD~2"))).toBeVisible();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeVisible();

  await comment(page, "BRAVO", "Why uppercase?");
  await expectBetween(page, "Why uppercase?", "BRAVO", "charlie");

  const opened = await openReview(page, 1);

  await expect(opened.getByRole("list")).toHaveAccessibleName("b.txt");
  await expect(pending(opened, "Why uppercase?")).toContainText(
    /^On line 3 of b\.txt: “.+”\+3\s*BRAVO/u,
  );
});
