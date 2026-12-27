import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { writeFile } from "../test/repository";
import { committedBars, fact, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, headingOf } from "./keyboard";
import { hold, requestOf } from "./messages";
import { button, line, openFile } from "./panel";
import { openOverview, openPullOf, pullBar } from "./pull-overview";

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

test("what's opened in a tab while it waits to know whose pull request it is stays open", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });
  const read = await hold(page, requestOf("pull-request.threads"));

  await app.openPanel(pull.found);
  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  await expect(committedBars(page)).toHaveText([/b\.txt/u]);

  read.release();

  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
  await expect(committedBars(page)).toHaveText([/b\.txt/u]);
});

test("a tab opens the first file once GitHub takes longer than a second to say whose the pull request is, and all of someone else's in its place once it has", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const read = await hold(page, requestOf("pull-request.threads"));

  await app.openPanel(pull.found);

  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
  await expect(button(page, "a.txt")).toBeFocused();

  read.release();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(committedBars(page)).toHaveText([/a\.txt/u, /b\.txt/u]);
  await expect(headingOf(page, "COMMITTED FILES")).toBeFocused();
});

// What someone does in the panel that opens nothing.
const touches = {
  "pressed a key in": async (page: Page) => {
    await page.keyboard.press("Shift");
  },
  "pressed the pointer in": async (page: Page) => {
    await line(page, "changed a").click();
  },
  scrolled: async (page: Page) => {
    await line(page, "changed a").hover();
    await page.mouse.wheel(0, 10);
  },
};

for (const [how, touch] of Object.entries(touches)) {
  test.describe(`once someone has ${how} the panel`, () => {
    test("the first file a tab opened stays open, though GitHub says after that that the pull request is someone else's", async ({
      app,
      page,
      pullRequest,
      repository,
    }) => {
      const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });
      const read = await hold(page, requestOf("pull-request.threads"));

      await app.openPanel(pull.found);
      await expect(committedBars(page)).toHaveText([/a\.txt/u]);
      await touch(page);
      read.release();

      await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
      await expect(committedBars(page)).toHaveText([/a\.txt/u]);
    });
  });
}

test("another tab opened on someone else's pull request opens all its files before GitHub has answered again, as it's known whose it is", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  await openOverview(page, app, await openPullOf(repository, pullRequest));
  await hold(page, requestOf("pull-request.threads"));
  await page.reload();
  await expect(pullBar(page)).toContainText("Reading #12\u2026");
  await button(page, "New tab").click();
  await page.getByRole("menuitem", { name: /^Better Diff\b/u }).click();

  await expect(page.getByRole("button", { name: "Better Diff", exact: true })).toHaveCount(2);
  await expect(pullBar(page)).toContainText("Reading #12\u2026");
  await expect(committedBars(page)).toHaveText([/a\.txt/u, /b\.txt/u]);
});
