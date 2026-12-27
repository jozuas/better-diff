import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { commitFile, fact } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { openEmptyReview, postButton, postQuestion, verdictOption } from "./posting";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { messageBox } from "./review";
import { threadOf } from "./threads";

test("as the branch is pushed, its commits aren't said to be unpushed any more, though GitHub hasn't been asked since, and then it's asked, so that no thread's lines are either", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const quiet = "kept\nalpha\nBravo, quietly\ncharlie\ndelta\n";
  const changed = fact(pullBar(page), "Changed");

  commitFile(repository, "a.txt", quiet, "Quieten bravo");
  await openDiscussed(page, app, pull);
  await expect(changed).toContainText("3 commits \u00B7 1 commit isn't pushed yet");
  await expect(threadOf(page, "bob")).toContainText("Changed, not pushed");

  const release = await pull.hold("reviewThreads");

  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);

  await expect(changed).toHaveText(/3 commits$/u);
  await expect(threadOf(page, "bob")).toContainText("Changed, not pushed");

  await release();

  await expect(threadOf(page, "bob")).toContainText("Line changed");
  await expect(changed).toHaveText(/3 commits$/u);
});

test("what's asked before a review's posted is asked of the pull request as it is then, which is read again first", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  await page.clock.install();

  const pull = await openPullOf(repository, pullRequest);

  await openOverview(page, app, pull);

  const opened = await openEmptyReview(page);

  await messageBox(opened).fill("Reads well");
  await verdictOption(opened, "Approve").click();

  const head = pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });

  const release = await pull.hold("reviewThreads");

  await page.clock.fastForward(6000);
  await postButton(opened, "Approve").click();

  await expect(opened.getByRole("status")).toHaveText("Checking the pull request\u2026");
  await expect(postQuestion(opened)).toHaveCount(0);

  await release();

  await expect(postQuestion(opened)).toHaveText(
    `Approve ${pull.repository} #12 with the message, as ${viewer}?Approves ${head.slice(0, 7)}, 1 commit newer than what you've read`,
  );
});
