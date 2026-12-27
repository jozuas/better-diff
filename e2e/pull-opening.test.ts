import { viewer } from "../test/github";
import { writeFile } from "../test/repository";
import { committedBars, fact, saying, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, headingOf } from "./keyboard";
import { hold, requestOf } from "./messages";
import { button, openFile } from "./panel";
import { openPullOf, pullBar } from "./pull-overview";

test("a tab opened on the viewer's own pull request opens the first of its files", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { author: viewer, title: "Mine" });

  await app.openPanel(pull.found);

  await expect(pullBar(page)).toHaveText("#12 Mine \u00B7 you");
  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
});

test("a tab opened with something uncommitted opens the first of that, though the branch has someone else's pull request", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  writeFile(repository, "a.txt", "changed again\n");
  await app.openPanel(pull.found);

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expect(button(page, "Review")).toBeVisible();
  await expect(pullBar(page)).toHaveCount(0);

  await showTab(page, "Commits");
  await headingOf(page, "COMMITS").click();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
});

test("a tab waits to know whose pull request it is, but not once something is opened, or GitHub takes long", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });
  const read = await hold(page, requestOf("pull-request.threads"));

  await app.openPanel(pull.found);

  await expect(saying(page, "Reading #12\u2026")).toBeVisible();
  await expect(committedBars(page)).toHaveCount(0);

  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  await expect(committedBars(page)).toHaveText([/b\.txt/u]);

  read.release();

  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
  await expect(committedBars(page)).toHaveText([/b\.txt/u]);
});
