import type { Locator, Page } from "@playwright/test";

import { hashOf } from "../test/commits";
import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { commitFile, commitRow, fact, gitLines, shortOf, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button, clipboardOf, openFile } from "./panel";
import { openEmptyReview, postButton, postQuestion } from "./posting";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { editor, messageBox, pending, startComment } from "./review";
import { buttonIn, showPull, standingAt } from "./threads";

// Runs the command that the notice copies, in the repository.
async function runCopied(page: Page, notice: Locator, repository: string): Promise<void> {
  await buttonIn(notice, "Copy command").click();
  await expect.poll(clipboardOf(page)).toMatch(/^git /u);

  const command = await clipboardOf(page)();

  runGit(repository, command.split(" ").slice(1));
}

test("once pushed commits are rewritten here, the panel says so, rather than that GitHub's aren't here, and the Pull request tab how to push them, until they are", async ({
  app,
  context,
  page,
  pullRequest,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  const pull = await openPullOf(repository, pullRequest);
  const pushed = shortOf(repository);
  const changed = fact(pullBar(page), "Changed");

  runGit(repository, ["commit", "--quiet", "--amend", "--message", "Add b again"]);
  await openOverview(page, app, pull);

  await expect(standingAt(page, "#12, Rewritten here, not pushed")).toBeVisible();
  await expect(changed).toHaveText(/2 commits \u00B7 Rewritten here, not pushed$/u);

  const opened = await openEmptyReview(page);

  await messageBox(opened).fill("Reads well");
  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    `Post the message to ${pull.repository} #12, as ${viewer}?Reviews ${pushed}: what you've rewritten since isn't pushed yet`,
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  await expect(notice).toContainText(
    "You've rewritten commits that are on GitHubPush with:git push --force-with-lease",
  );
  await runCopied(page, notice, repository);

  await expect(notice).toHaveCount(0);
  await expect(standingAt(page, "#12")).toBeVisible();
  await expect(changed).toHaveText(/2 commits$/u);
  expect(gitLines(repository, ["ls-remote", "origin", "fix-login"])).toStrictEqual([
    `${hashOf(repository, "HEAD")}\trefs/heads/fix-login`,
  ]);
});

test("a commit that's only taken off here is said to be one on GitHub that isn't here, to pull, rather than rewritten, to push by force", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  runGit(repository, ["reset", "--quiet", "--hard", "HEAD~1"]);
  await openOverview(page, app, pull);

  await expect(standingAt(page, "#12, 1 commit on GitHub isn't here")).toBeVisible();

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  await expect(notice).toHaveText(
    "1 commit on GitHub isn't herePull the branch to see what it changes.",
  );

  runGit(repository, ["pull", "--quiet", "--ff-only"]);

  await expect(notice).toHaveCount(0);
  await expect(standingAt(page, "#12")).toBeVisible();
});

test("once the branch is rewritten on GitHub, the panel says so, and calls only the commits GitHub never had unpushed, and the Pull request tab says how to take it over, which keeps those", async ({
  app,
  context,
  page,
  pullRequest,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  const pull = await openPullOf(repository, pullRequest);

  const head = pull.push((clone) => {
    writeFile(clone, "b.txt", "another b\n");
  }, "HEAD~1");

  commitFile(repository, "c.txt", "c\n", "Add c");
  await openOverview(page, app, pull);

  await expect(standingAt(page, "#12, Rewritten on GitHub")).toBeVisible();
  await expect(fact(pullBar(page), "Changed")).toHaveText(
    /3 commits \u00B7 Rewritten on GitHub \u00B7 1 commit isn't pushed yet$/u,
  );

  await showTab(page, "Commits");

  await expect(
    page.getByText("Rewritten on GitHub \u00B7 1 commit isn't pushed yet", { exact: true }),
  ).toBeVisible();

  runGit(repository, ["fetch", "--quiet"]);

  const unpushed = { name: "Unpushed to origin/fix-login", exact: true } as const;

  await expect(page.getByRole("img", unpushed)).toHaveCount(1);
  await expect(commitRow(page, "COMMITS (3)", "Add c").getByRole("img", unpushed)).toBeVisible();

  const opened = await openEmptyReview(page);

  await messageBox(opened).fill("Reads well");
  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    `Post the message to ${pull.repository} #12, as ${viewer}?Reviews ${head.slice(0, 7)}, rewritten on GitHub since what you've read1 commit isn't pushed yet`,
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  await expect(notice).toContainText(
    "The branch was rewritten on GitHubTake it over with:git pull --rebase",
  );
  await runCopied(page, notice, repository);

  await expect(notice).toHaveCount(0);
  await expect(standingAt(page, "#12")).toBeVisible();
  expect(hashOf(repository, "HEAD~1")).toBe(head);
  expect(gitLines(repository, ["log", "--format=%s", "main..HEAD"])).toStrictEqual([
    "Add c",
    "Pushed by someone else",
    "Change a",
  ]);
});

test("a comment on a line that only commits GitHub no longer has have says that, rather than to push it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const why = "Its line is no longer on GitHub";

  pull.push((clone) => {
    writeFile(clone, "b.txt", "another b\n");
  }, "HEAD~1");
  await openOverview(page, app, pull);
  await openFile(page, "COMMITTED FILES (2)", "b.txt");
  await startComment(page, "added b");

  await expect(page.getByText(why, { exact: true })).toBeVisible();

  await editor(page).fill("Why this?");
  await button(page, "Save review comment").click();

  await expect(pending(page, "Why this?")).toContainText(why);
});
