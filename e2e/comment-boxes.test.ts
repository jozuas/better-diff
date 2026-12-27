import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { changeA, editor, startComment } from "./review";
import { answerGitHub, buttonIn, onLine, replyEditor, threadBy, threadOf } from "./threads";

test("where the branch has a pull request, the box for a comment, or a reply, says it's posted with the review, and its button that it adds it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();
  await startComment(page, "BRAVO");

  await expect(button(page, "Save review comment")).toHaveText("Add comment");
  await expect(page.getByText("Posted with your review", { exact: true })).toBeVisible();

  await editor(page).press("Escape");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();

  await expect(replyEditor(page)).toBeFocused();
  await expect(button(page, "Save reply")).toHaveText("Add reply");
  await expect(page.getByText("Posted with your review", { exact: true })).toBeVisible();
});

test("on the viewer's own pull request, whose review can go to an agent, the box for a comment says only that it's sent with the review", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, []);

  github.read = { isOwn: true };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");

  await expect(button(page, "Save review comment")).toHaveText("Add comment");
  await expect(page.getByText("Sent with your review", { exact: true })).toBeVisible();
});

test("in a locked conversation, the box for a comment says that it can't be posted, on the viewer's own pull request, that it goes to an agent before that", async ({
  app,
  page,
  repository,
}) => {
  const locked = "The conversation is locked: this can't be posted";

  changeA(repository);

  const github = await answerGitHub(page, []);

  github.read = { isLocked: true };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");

  await expect(page.getByText(locked, { exact: true })).toBeVisible();

  github.read = { isLocked: true, isOwn: true };
  await page.reload();
  await startComment(page, "BRAVO");

  await expect(
    page.getByText(`Goes to an agent with your review. ${locked}`, { exact: true }),
  ).toBeVisible();
});

test("without a pull request, the box for a comment says nothing of one", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");

  await expect(button(page, "Save review comment")).toHaveText("Comment");
  await expect(page.getByText("Posted with your review", { exact: true })).toHaveCount(0);
});
