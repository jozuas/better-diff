import type { Page } from "@playwright/test";

import { viewer } from "../test/github";
import { showTab } from "./commits";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import { button } from "./panel";
import { confirmPost, openMenu, postNotice, pullItem } from "./posting";
import { comment, editor, openReview, pending } from "./review";
import { buttonIn } from "./threads";

test("two devices that post the same review at once post it once", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const pages = [page, otherDevice.page];

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await Promise.all(
    pages.map(async (each) => {
      await openMenu(each, await openReview(each, 1));
      await pullItem(each, "Comment").click();
    }),
  );
  await Promise.all(
    pages.map(async (each) => {
      await pullItem(each, `Confirm: post 1 comment as ${viewer}?`).click();
    }),
  );

  await Promise.all(
    pages.map(async (each) => {
      await expect(pending(each, "Not needed")).toHaveCount(0);
      await each.keyboard.press("Escape");
      await showTab(each, "Commits");
      await expect(threadSaying(each, viewer, "Not needed")).toBeVisible();
    }),
  );
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Not needed" }] },
  ]);
});

// Starts an edit of the pending comment that has it say something else.
async function edit(page: Page, said: string, body: string): Promise<void> {
  await buttonIn(pending(page, said), "Edit review comment").click();
  await editor(page).fill(body);
}

test("a review isn't posted where another device has edited a comment of it meanwhile, which is still pending as it says now", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");

  const release = await pull.hold("addPullRequestReview");
  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);
  await pull.askedFor("addPullRequestReview");
  await edit(other, "Not needed", "Needed after all");
  await button(other, "Save review comment").click();
  await expect(pending(opened, "Needed after all")).toBeVisible();
  await release();

  await expect(postNotice(opened)).toContainText("changed meanwhile");
  await expect(pending(opened, "Needed after all")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);
});

test("an edit another device has started of a comment that's posted since is over, and makes no other", async ({
  app,
  otherDevice,
  page,
  pullRequest,
  repository,
}) => {
  const other = otherDevice.page;
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await otherDevice.app.openPanel();
  await showTab(other, "Commits");
  await edit(other, "Not needed", "Said too late");
  await openMenu(page, await openReview(page, 1));
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();

  await expect(editor(other)).toHaveCount(0);
  await expect(button(other, "Review")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Not needed" }] },
  ]);
});
