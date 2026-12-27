import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { confirmButton, openEmptyReview, postButton, postQuestion, verdictOption } from "./posting";
import { openOverview, openPullOf } from "./pull-overview";
import { messageBox } from "./review";

test("what's asked before a review's posted says that its commit is newer than what's here to read, and how many commits here aren't pushed, each until it's no longer so", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const question = `Approve ${pull.repository} #12 with the message, as ${viewer}?`;

  const head = pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });

  writeFile(repository, "d.txt", "d\n");
  runGit(repository, ["add", "d.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add d"]);
  await openOverview(page, app, pull);

  const opened = await openEmptyReview(page);

  await messageBox(opened).fill("Reads well");
  await verdictOption(opened, "Approve").click();
  await postButton(opened, "Approve").click();

  await expect(postQuestion(opened)).toHaveText(
    `${question}Approves ${head.slice(0, 7)}, 1 commit newer than what you've read1 commit isn't pushed yet`,
  );
  await expect(confirmButton(opened, "Approve")).toBeEnabled();

  runGit(repository, ["pull", "--quiet", "--rebase", "origin", "fix-login"]);

  await expect(postQuestion(opened)).toHaveCount(0);

  await postButton(opened, "Approve").click();

  await expect(postQuestion(opened)).toHaveText(`${question}1 commit isn't pushed yet`);

  await confirmButton(opened, "Approve").click();

  await expect(opened).toBeHidden();
  expect(await pull.reviews()).toMatchObject([{ author: viewer, state: "APPROVED" }]);
});
