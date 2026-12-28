import { host } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { comparisonBar, saying, showTab } from "./commits";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import { clipboardOf, openFile } from "./panel";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { answerPullRequest } from "./pull-request";
import { buttonIn, listedThread, pullOfFixLogin, pullTab, showPull, standingAt } from "./threads";

test("while the pull request has commits that aren't here, the bar under the diff says so, as do its own over a file, and its tab", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });

  await openOverview(page, app, pull);
  await expect(standingAt(page, "#12")).toBeVisible();

  for (const content of ["c\n", "changed c\n"]) {
    pull.push((clone) => {
      writeFile(clone, "c.txt", content);
    });
  }

  await page.reload();

  await expect(standingAt(page, "#12, 2 commits on GitHub aren't here")).toBeVisible();

  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada2 commits on GitHub aren't here");

  runGit(repository, ["fetch", "--quiet", "origin"]);

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toHaveText(
    "2 commits on GitHub aren't herePull the branch to see what they change.",
  );

  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);

  await expect(standingAt(page, "#12")).toBeVisible();
  await expect(listed.getByRole("status")).toHaveCount(0);
  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
});

test("while Paseo has yet to fetch the commits that aren't here, and so has none to pull, the tab says how to, with the command to copy", async ({
  app,
  context,
  page,
  pullRequest,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  const pull = await openPullOf(repository, pullRequest);
  const ssh = runGit(repository, ["config", "core.sshCommand"]).trim();

  // Has Paseo's own fetches, which go over ssh, fail, as if it had yet to fetch.
  runGit(repository, ["config", "core.sshCommand", "false"]);
  pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });
  await openOverview(page, app, pull);

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  await expect(notice).toContainText(
    "1 commit on GitHub isn't herePaseo hasn't fetched it yet. Pull in Paseo once it has, or run:git pull",
  );

  await listed.getByRole("button", { name: /^#12 /u }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(buttonIn(listed, "Copy command")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect.poll(clipboardOf(page)).toBe("git pull");

  runGit(repository, ["config", "core.sshCommand", ssh]);
  runGit(repository, ["fetch", "--quiet", "origin"]);

  await expect(notice).toHaveText(
    "1 commit on GitHub isn't herePull the branch to see what it changes.",
  );
  await expect(buttonIn(listed, "Copy command")).toHaveCount(0);
});

test("where the commits that aren't here are on a remote that Paseo doesn't fetch by itself, as a fork's, the tab says that, and how to pull them", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const url = runGit(repository, ["config", "remote.origin.url"]).trim();

  runGit(repository, ["remote", "add", "casey", url]);
  runGit(repository, ["fetch", "--quiet", "casey"]);
  runGit(repository, ["branch", "--quiet", "--set-upstream-to=casey/fix-login"]);
  pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });
  await openOverview(page, app, pull);

  const listed = await showPull(page);
  const notice = listed.getByRole("status");

  await expect(notice).toContainText(
    "1 commit on GitHub isn't herePaseo doesn't fetch it by itself. Pull with:git pull",
  );

  runGit(repository, ["pull", "--quiet"]);

  await expect(notice).toHaveCount(0);
  await expect(standingAt(page, "#12")).toBeVisible();
});

test("a thread whose lines commits that aren't here change says so, under them and in its row, and once they're here, that they've changed", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  pull.push((clone) => {
    writeFile(clone, "a.txt", "kept\nalpha\nbravo\ncharlie\ndelta\necho\n");
  });
  await openDiscussed(page, app, pull);
  await showPull(page);

  const shown = threadSaying(page, "bob", "Why loud?");
  const row = listedThread(page, "bob");

  await expect(shown).toContainText("Changed on GitHub, not here yet");
  await expect(row).toContainText("Changed on GitHub, not here yet");

  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);

  await expect(shown).toContainText("Line changed");
  await expect(row).toContainText("Line changed");
  await expect(row).not.toContainText("not here yet");
});

test("once another branch is checked out, nothing shows of the last one's pull request, nor of its commits that aren't here, though Paseo still gives it, until its own is again", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });
  await answerPullRequest(page, {
    read: true,
    pullRequest: { ...pullOfFixLogin, repository: pull.repository, host },
  });
  await openOverview(page, app, pull);
  await showTab(page, "Commits");

  const behind = saying(page, "1 commit on GitHub isn't here yet");

  await expect(behind).toHaveCount(2);

  runGit(repository, ["switch", "--quiet", "--create", "other", "main"]);

  await expect(comparisonBar(page, "origin/main...other")).toBeVisible();
  await expect(pullTab(page)).toHaveCount(0);
  await expect(standingAt(page, "#12, 1 commit on GitHub isn't here")).toHaveCount(0);
  await expect(behind).toHaveCount(0);

  runGit(repository, ["switch", "--quiet", "fix-login"]);

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible();
  await expect(pullTab(page)).toBeVisible();
  await expect(saying(page, "1 commit on GitHub isn't here yet").first()).toBeVisible();
});
