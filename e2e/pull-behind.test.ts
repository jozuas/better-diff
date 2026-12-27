import { runGit, writeFile } from "../test/repository";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { listedThread, showPull, standingAt } from "./threads";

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

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toHaveText(
    "2 commits on GitHub aren't herePull the branch to see what they change.",
  );

  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);

  await expect(standingAt(page, "#12")).toBeVisible();
  await expect(listed.getByRole("status")).toHaveCount(0);
  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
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
