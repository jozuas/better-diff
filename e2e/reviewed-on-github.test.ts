import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { saying, showTab, sinceReviewBar, sinceReviewRow } from "./commits";
import { expect, test } from "./fixtures";
import { heading } from "./keyboard";
import { group, line } from "./panel";
import { openOverview, openPullOf } from "./pull-overview";
import { changedBars, sendReview } from "./since-review";

test("once the viewer has reviewed the pull request on GitHub, from wherever, Commits has a row of the changes since, without what its base has had meanwhile, though the branch is rebased onto that", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.review({ author: viewer, state: "CHANGES_REQUESTED", body: "Say why" });
  await pull.review({ author: "grace", state: "APPROVED" });

  runGit(repository, ["checkout", "--quiet", "main"]);
  writeFile(repository, "base.txt", "base\n");
  runGit(repository, ["add", "base.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add base.txt"]);
  runGit(repository, ["push", "--quiet", "origin", "main"]);
  runGit(repository, ["checkout", "--quiet", "fix-login"]);
  runGit(repository, ["rebase", "--quiet", "main"]);
  writeFile(repository, "b.txt", "added b\nbecause\n");
  runGit(repository, ["commit", "--quiet", "--all", "--message", "Say why"]);
  runGit(repository, ["push", "--quiet", "--force", "origin", "fix-login"]);

  await openOverview(page, app, pull);
  await showTab(page, "Commits");

  await expect(sinceReviewRow(page)).toHaveText("Changes since last review1 file");

  await sinceReviewRow(page).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since you requested changes .+ \u00B7 .+ ago$/u);
  await expect(changedBars(page)).toHaveText([/b\.txt/u]);
  await expect(line(page, "because")).toBeVisible();
  await expect(line(page, "added b")).toBeVisible();

  await showTab(page, "Files");

  await expect(group(page, "SINCE LAST REVIEW (1)")).toHaveText(["b.txt"]);
});

test("the changes since a review on GitHub go from its commit, though it was force-pushed away, and never here", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  const reviewed = pull.push((clone) => {
    writeFile(clone, "b.txt", "added b\nby someone else\n");
  });

  await pull.review({ author: viewer, state: "APPROVED" });
  runGit(repository, ["push", "--quiet", "--force", "origin", "fix-login"]);
  expect(() => runGit(repository, ["cat-file", "-e", reviewed])).toThrow();

  await openOverview(page, app, pull);
  await showTab(page, "Commits");
  await sinceReviewRow(page).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since you approved /u);
  await expect(changedBars(page)).toHaveText([/b\.txt/u]);
  await expect(line(page, "by someone else")).toBeVisible();
});

test("where the commit of the viewer's review on GitHub is gone from there too, there's no row of the changes since", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  const reviewed = pull.push((clone) => {
    writeFile(clone, "b.txt", "added b\nby someone else\n");
  });

  await pull.review({ author: viewer, state: "APPROVED" });
  await pull.change({ goneCommits: [reviewed] });
  runGit(repository, ["push", "--quiet", "--force", "origin", "fix-login"]);

  await openOverview(page, app, pull);
  await showTab(page, "Commits");

  await expect(heading(page, "COMMITS (2)")).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
  await expect(sinceReviewRow(page, true)).toHaveCount(0);
});

test("while there are commits on GitHub that aren't here, that nothing has changed since the last review says so", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.review({ author: viewer, state: "APPROVED" });
  pull.push((clone) => {
    writeFile(clone, "b.txt", "added b\nby someone else\n");
  });

  await openOverview(page, app, pull);
  await showTab(page, "Commits");
  await sinceReviewRow(page, true).click();

  await expect(
    saying(page, "No changes since the last review \u00B7 1 commit on GitHub isn't here yet"),
  ).toBeVisible();
});

test("the changes since the last review go from whichever is later, one sent to an agent or one on GitHub", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.review({ author: viewer, state: "APPROVED" });
  writeFile(repository, "a.txt", "changed a\nCHARLIE\n");

  await app.openPanel(pull.found);
  await showTab(page, "Commits");
  await expect(sinceReviewRow(page)).toHaveText("Changes since last review1 file");

  await showTab(page, "Files");
  await sendReview(page, agents);
  await showTab(page, "Commits");

  await expect(sinceReviewRow(page, true)).toBeVisible();

  writeFile(repository, "b.txt", "changed b\n");
  await sinceReviewRow(page).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since the review sent /u);
  await expect(changedBars(page)).toHaveText([/b\.txt/u]);
});
