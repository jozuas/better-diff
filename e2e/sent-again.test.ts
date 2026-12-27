import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { changeA, comment, messageBox, openReview, sendTo } from "./review";
import { answerGitHub, sectionOf, showPull, threadOf, threadRow } from "./threads";

test("a review sent to the agent that has had a thread, with a comment on the thread's file, says it's with the agent again, until that's done with the review too, and says nothing of a thread the agent was never sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await send(page, "grace", "Reviewer");
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await showPull(page);
  await expect(sectionOf(page, "WAITING FOR YOU (2)")).toBeVisible();
  await comment(page, "charlie", "Here too");

  const opened = await openReview(page, 1);

  await messageBox(opened).fill("Work");
  await sendTo(page, opened, "Reviewer");

  await expect(threadRow(page, "grace")).toContainText(/With Reviewer.*Just now/su);
  await expect(sectionOf(page, "WITH AGENTS (1)")).toBeVisible();
  await expect(sectionOf(page, "WAITING FOR YOU (1)")).toBeVisible();
  await expect(threadRow(page, "linus")).not.toContainText("Reviewer");

  reviewer.finish();

  await expect(threadRow(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await expect(sectionOf(page, "WAITING FOR YOU (2)")).toBeVisible();
});
