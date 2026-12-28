import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import { fact, saying, showTab, sinceReviewBar, sinceReviewRow } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { heading, hint, hunkBar } from "./keyboard";
import { button, group, line } from "./panel";
import { confirmButton, openEmptyReview, postButton, postQuestion, verdictOption } from "./posting";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { agentItem, comment, openReview, sendTo } from "./review";
import { changedBars, sendReview } from "./since-review";
import { buttonIn, showPull, threadOf } from "./threads";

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

test("the pull request says what's changed since the viewer's review, in its overview and its tab, once its commits are here, and shows it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const said = "2 files changed since your review";

  await pull.review({ author: viewer, state: "CHANGES_REQUESTED", body: "Say why" });
  pull.push((clone) => {
    writeFile(clone, "b.txt", "added b\nbecause\n");
    writeFile(clone, "c.txt", "c\n");
  });
  await openOverview(page, app, pull);

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toContainText("1 commit on GitHub isn't here");
  await expect(button(page, said)).toHaveCount(0);

  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);

  await expect(listed.getByRole("status")).toHaveText(said);
  await expect(fact(pullBar(page), "Reviews")).toHaveText(
    /^ReviewsYou requested changes .+ ago \u00B7 2 files changed since your review$/u,
  );

  await fact(pullBar(page), "Reviews").getByRole("button", { name: said }).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since you requested changes /u);
  await expect(changedBars(page)).toHaveText([/b\.txt/u, /c\.txt/u]);

  await listed.getByRole("button", { name: /^#12 /u }).focus();
  await page.keyboard.press("Enter");

  await expect(pullBar(page)).toBeVisible();

  await page.keyboard.press("ArrowDown");

  await expect(listed.getByRole("button", { name: said })).toBeFocused();
  await expect(hint(page, "\u21A9|Enter", "Show changes")).toBeVisible();

  await page.keyboard.press("Enter");

  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(listed).toBeVisible();
});

test("→ on what's changed since the viewer's review shows that, with focus on its first hunk, in the pull request's tab and in its overview", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.review({ author: viewer, state: "CHANGES_REQUESTED", body: "Say why" });
  pull.push((clone) => {
    writeFile(clone, "b.txt", "added b\nbecause\n");
  });
  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);
  await openOverview(page, app, pull);

  const listed = await showPull(page);
  const said = "1 file changed since your review";
  const bar = listed.getByRole("button", { name: /^#12 /u });

  await listed.getByRole("button", { name: said }).focus();

  await expect(hint(page, "\u2192", "Diff")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(sinceReviewBar(page)).toHaveText(/^Since you requested changes /u);
  await expect(hunkBar(page, "b.txt")).toBeFocused();
  await expect(listed).toBeVisible();

  await bar.focus();
  await page.keyboard.press("ArrowRight");

  await expect(pullBar(page)).toBeFocused();
  await expect(hint(page, "\u2192", "Since your review")).toBeVisible();

  await page.keyboard.press("ArrowRight");

  await expect(sinceReviewBar(page)).toBeVisible();
  await expect(hunkBar(page, "b.txt")).toBeFocused();
});

test("what a review was posted over that wasn't here to read is what's changed since it, once that's pulled", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const said = "1 file changed since your review";

  const head = pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });

  await openOverview(page, app, pull);

  const opened = await openEmptyReview(page);

  await verdictOption(opened, "Approve").click();
  await postButton(opened, "Approve").click();
  await expect(postQuestion(opened)).toContainText("1 commit newer than what you've read");
  await confirmButton(opened, "Approve").click();
  await expect(opened).toHaveCount(0);
  expect(await pull.reviews()).toMatchObject([{ author: viewer, state: "APPROVED", commit: head }]);

  await showTab(page, "Commits");

  await expect(button(page, "Changes since last review, 1 commit not here")).toBeVisible();

  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);

  await expect(sinceReviewRow(page)).toHaveText("Changes since last review1 file");

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toHaveText(said);

  await listed.getByRole("button", { name: said }).click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since you approved /u);
  await expect(changedBars(page)).toHaveText([/c\.txt/u]);

  await page.reload();

  await expect(changedBars(page)).toHaveText([/c\.txt/u]);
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

test("while there are commits on GitHub that aren't here, the row of the changes since the last review says so in place of that there are none, as does the view", async ({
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

  const row = button(page, "Changes since last review, 1 commit not here");

  await expect(row).toHaveText("Changes since last review1 commit not here");
  await expect(sinceReviewRow(page, true)).toHaveCount(0);
  await expect(fact(pullBar(page), "Changed")).toContainText("1 commit on GitHub isn't here yet");
  await expect(saying(page, "1 commit on GitHub isn't here yet")).toHaveCount(1);

  await row.click();

  await expect(
    saying(page, "No changes since the last review \u00B7 1 commit on GitHub isn't here yet"),
  ).toBeVisible();
});

test("on someone else's pull request, what the author has changed since the viewer's review stays to be read, whatever's sent to an agent meanwhile, and nothing sent to one is what it's changed since", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const since = page.getByRole("button", { name: /^(?:Changes|No changes) since last /u });

  async function sendThread(): Promise<void> {
    await buttonIn(threadOf(page, "bob"), "Send to agent").click();
    await agentItem(page, "Reviewer").click();
    await expect(page.getByText("Thread sent to Reviewer.", { exact: true })).toBeVisible();
  }

  await openDiscussed(page, app, pull);
  await agents.start("Reviewer");
  await sendThread();
  await expect(threadOf(page, "bob")).toContainText("Reviewer finished", { timeout: 30_000 });
  await expect(since).toHaveCount(0);

  await pull.review({ author: viewer, state: "CHANGES_REQUESTED", body: "Say why" });
  pull.push((clone) => {
    writeFile(clone, "b.txt", "because\n");
  });
  runGit(repository, ["pull", "--quiet", "origin", "fix-login"]);
  await page.reload();
  await sinceReviewRow(page).click();
  await expect(changedBars(page)).toHaveText([/b\.txt/u]);

  await comment(page, "because", "Of what?");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await heading(page, "COMMITS (3)").click();
  await sendThread();

  await expect(since).toHaveText("Changes since last review1 file");

  await since.click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since you requested changes /u);
  await expect(changedBars(page)).toHaveText([/b\.txt/u]);
});

test("on the viewer's own pull request, the changes since the last review go from whichever is later, one sent to an agent or one on GitHub", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { author: viewer });

  await pull.review({ author: viewer, body: "Ready" });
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

test("on the viewer's own pull request, the changes since go from whichever is later, threads sent to an agent or a review on GitHub, and are called after it", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest, { author: viewer });

  await pull.review({ author: viewer, body: "Ready" });
  await openDiscussed(page, app, pull);
  await expect(sinceReviewRow(page, true)).toBeVisible();

  writeFile(repository, "early.txt", "early\n");

  await expect(sinceReviewRow(page)).toHaveText("Changes since last review1 file");

  await agents.start("Reviewer");
  await buttonIn(await showPull(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await showTab(page, "Commits");

  await expect(button(page, "No changes since last sent")).toBeVisible();
  await expect(threadOf(page, "bob")).toContainText("Reviewer finished", { timeout: 30_000 });

  writeFile(repository, "later.txt", "later\n");
  await button(page, "Changes since last sent").click();

  await expect(sinceReviewBar(page)).toHaveText(/^Since the threads sent /u);
  await expect(changedBars(page)).toHaveText([/later\.txt/u]);

  await pull.review({
    author: viewer,
    body: "Quieter now",
    submittedAt: new Date().toISOString(),
  });
  await page.reload();

  await expect(sinceReviewRow(page)).toHaveText("Changes since last review2 files");
  await expect(button(page, "Changes since last sent")).toHaveCount(0);
  await expect(sinceReviewBar(page)).toHaveText(/^Since you commented /u);
  await expect(changedBars(page)).toHaveText([/early\.txt/u, /later\.txt/u]);

  await showTab(page, "Files");

  await expect(heading(page, "SINCE LAST REVIEW (2)")).toBeVisible();
});
