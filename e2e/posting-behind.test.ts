import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { commitFile } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { confirmButton, openEmptyReview, postButton, postQuestion, verdictOption } from "./posting";
import { openOverview, openPullOf } from "./pull-overview";
import { messageBox, openReview } from "./review";
import { buttonIn, pendingReply, replyEditor, threadOf } from "./threads";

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

test("what's asked before a review's posted says which threads it resolves are changed only here, and what to do first, until the pull request has that", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const quiet = "kept\nalpha\nBravo, quietly\ncharlie\ndelta\n";
  const question = `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?`;

  writeFile(repository, "a.txt", quiet);
  await openDiscussed(page, app, pull);
  await buttonIn(threadOf(page, "bob"), "Reply to thread").click();
  await replyEditor(page).fill("Quietened");
  await buttonIn(threadOf(page, "bob"), "Reply and resolve").click();

  const opened = await openReview(page, 1);

  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    `${question}a.txt:3 is changed only here: commit and push first`,
  );

  commitFile(repository, "a.txt", quiet, "Quieten bravo");
  await expect(postQuestion(opened)).toHaveCount(0);
  await expect(threadOf(page, "bob")).toContainText("Changed, not pushed");
  await postButton(opened).click();

  await expect(postQuestion(opened)).toHaveText(
    `${question}1 commit isn't pushed yeta.txt:3 is changed only here: push first`,
  );
});

test("on one's own pull request, a reply to a thread that's changed only here says so in the review, and what's asked before it's posted names the thread, and says how many files aren't committed, which more of them don't take back", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest, { author: viewer });
  const question = `Post 1 reply to ${pull.repository} #12, as ${viewer}?`;
  const isChanged = "a.txt:3 is changed only here: commit and push first";

  writeFile(repository, "a.txt", "kept\nalpha\nBravo, quietly\ncharlie\ndelta\n");
  await openDiscussed(page, app, pull);
  await buttonIn(threadOf(page, "bob"), "Reply to thread").click();
  await replyEditor(page).fill("Done");
  await page.keyboard.press("ControlOrMeta+Enter");

  const opened = await openReview(page, 1);
  const listed = pendingReply(opened, "Done");

  await expect(listed).toContainText("Changed, not committed");
  await expect(listed).toHaveAccessibleDescription(
    "To bob, line 3 of a.txt, Changed, not committed: “Done”",
  );

  await opened.getByRole("button", { name: "Post to #12…", exact: true }).click();
  await expect(postQuestion(opened)).toHaveText(`${question}1 file isn't committed${isChanged}`);

  writeFile(repository, "notes.txt", "Quieter\n");
  await expect(postQuestion(opened)).toHaveText(`${question}2 files aren't committed${isChanged}`);

  await confirmButton(opened).click();

  await expect(opened).toBeHidden();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Done", isReply: true }] },
  ]);
});
