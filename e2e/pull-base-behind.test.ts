import { runGit, writeFile } from "../test/repository";
import { commitFile, commitRow, fact, gitLines, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { openOverview, openPullOf, pullBar } from "./pull-overview";

test("while what's new on the pull request's base isn't fetched, but is merged into its branch, it doesn't show as the branch's own", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  pull.push((clone) => {
    runGit(clone, ["checkout", "--quiet", "main"]);
    commitFile(clone, "release.txt", "1.4.0\n", "Release");
    runGit(clone, ["push", "--quiet", "origin", "main"]);
    runGit(clone, ["checkout", "--quiet", "fix-login"]);
    runGit(clone, ["merge", "--quiet", "--no-edit", "main"]);
    writeFile(clone, "c.txt", "c\n");
  });
  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);
  // Has Paseo's own fetches, which go over ssh, fail, as if it had yet to fetch.
  runGit(repository, ["config", "core.sshCommand", "false"]);
  await openOverview(page, app, pull);

  await expect(fact(pullBar(page), "Changed")).toHaveText(/^Changed3 files .*4 commits$/u);

  await showTab(page, "Commits");

  await expect(commitRow(page, "COMMITS (4)", "Pushed by someone else")).toBeVisible();
  await expect(commitRow(page, "COMMITS (4)", "Release")).toHaveCount(0);
  expect(gitLines(repository, ["log", "--format=%s", "origin/main..fix-login"])).toContain(
    "Release",
  );
});
