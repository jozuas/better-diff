import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { commitFile, sinceReviewBar } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { send } from "./handed";
import { line } from "./panel";
import { postButton, postQuestion } from "./posting";
import { openReview } from "./review";
import { buttonIn, replyEditor, showPull, threadOf, threadRow } from "./threads";

test("once an agent has finished with a thread, it says that its file has changed since it was sent, though its line hasn't, in the diff and in the Pull request tab, where pressing it shows the change, until that's pushed", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest, { author: viewer });
  const thread = threadOf(page, "bob");
  const louder = "kept\nalpha\nBRAVO\ncharlie\nDELTA\n";

  await openDiscussed(page, app, pull);

  const reviewer = await agents.start("Reviewer");

  await send(page, "bob", "Reviewer", "Work");
  await expect(thread).toContainText("With Reviewer");
  writeFile(repository, "a.txt", louder);
  reviewer.finish();

  await expect(thread).toContainText("Reviewer finished", { timeout: 15_000 });
  await expect(thread).toContainText("File changed, not committed");

  await showPull(page);
  await expect(threadRow(page, "bob")).toContainText("File changed, not committed");
  await threadRow(page, "bob").click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since the threads sent /u);
  await expect(line(page, "DELTA")).toBeVisible();
  await expect(thread).toBeVisible();

  commitFile(repository, "a.txt", louder, "Shout");
  await expect(threadRow(page, "bob")).toContainText("File changed, not pushed");

  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);
  await page.reload();

  await expect(threadRow(page, "bob")).toContainText("Reviewer finished");
  await expect(threadRow(page, "bob")).not.toContainText("File changed");
});

test("what's asked before a review's posted says that a thread it resolves is changed only here where an agent changed its file elsewhere", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const thread = threadOf(page, "bob");

  await openDiscussed(page, app, pull);
  await agents.start("Reviewer");
  await send(page, "bob", "Reviewer");
  await expect(thread).toContainText("Reviewer finished", { timeout: 15_000 });
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\nDELTA\n");
  await expect(thread).toContainText("File changed, not committed");

  await buttonIn(thread, "Reply to thread").click();
  await replyEditor(page).fill("It's consistent now");
  await buttonIn(thread, "Reply and resolve").click();

  const opened = await openReview(page, 1);

  await postButton(opened).click();

  await expect(postQuestion(opened)).toHaveText(
    `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?a.txt:3 is changed only here: commit and push first`,
  );
});
